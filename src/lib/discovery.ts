// Discovery calls: website leads are emailed an invite to book a free 15 or 30 minute call, pick a slot on a private booking page,
// and get a video meeting, a calendar invite and reminders. Staff see who opened the email, clicked the link and booked.
// Rules that matter:
//  - Off until an administrator turns it on (Settings > Discovery calls), so deploying sends nothing. Turning it on also invites open
//    website leads from the last backfillDays, a few at a time.
//  - Invites and nudges together stay under dailyCap per company day, because the mail plan's daily allowance is shared with all
//    other system mail. Booking confirmations and reminders are never held back by the cap.
//  - Slots sit inside office hours (working calendar), skip lunch, weekly offs and holidays, the host's other calls and meetings,
//    and anything outside clientEarliest..clientLatest in the Client's own time zone. The server checks the slot again on booking.
//  - Nudges stop when the lead books, replies to any company mailbox, unsubscribes, or is won, lost or converted.
//  - "Opened" comes from an image in the email; some mail apps load images by themselves (Apple Mail), so it is a hint. Clicks and
//    bookings are the reliable signals.
// Free of Next.js imports so it can be tested.
import crypto from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { renderEmail, type TemplateContent } from "./email-templates";
import { appUrl, brandFor, firstName, systemContent } from "./email-template-store";
import { MailError, sendEmail, type Attachment } from "./mailer";
import { createMeeting, guestLink } from "./meetings";
import { notifyMany, usersWithPermission } from "./notifications";
import { getWorkingContext, isTimeString, isWorkingDate, minutesOfTime, type Calendar } from "./working-calendar";
import { isSuppressed } from "./followups";
import { WEBSITE_SOURCE_NAME } from "./site-forms";

type Db = PrismaClient;
export class DiscoveryError extends Error { constructor(message: string, readonly status = 400) { super(message); } }

export const RELATED = "DISCOVERY"; // EmailMessage.relatedType of invites and nudges (what the daily cap counts)
export const RELATED_BOOKING = "DISCOVERY_BOOKING"; // confirmations and reminders (not capped)
export const DURATIONS = [15, 30] as const;
export const NOTICE_MINUTES = 120; // the earliest slot offered is this far from now, so the host has time to prepare
const DAY = 86_400_000;
const BATCH = 25;

export const STATUS_LABEL: Record<string, string> = { QUEUED: "Waiting to send", SENT: "Invite sent", BOOKED: "Call booked", STOPPED: "Stopped", FAILED: "Could not send" };
export const STOP_LABEL: Record<string, string> = {
  REPLIED: "They replied by email", WON: "Lead won or converted", LOST: "Lead lost", UNSUBSCRIBED: "Unsubscribed", NO_EMAIL: "No valid email address",
  SEND_FAILED: "Email kept failing", CANCELLED_BY_STAFF: "Stopped by staff",
};
export const BOOKING_LABEL: Record<string, string> = { BOOKED: "Booked", CANCELLED: "Cancelled", ATTENDED: "Attended", NO_SHOW: "No-show" };

import { validTimezone, wallClock, zonedTime } from "./discovery-time";
export { fitsClientDay, validTimezone, wallClock, zonedTime } from "./discovery-time";

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

export function formatWhen(at: Date, tz: string, withZone = true): string {
  const s = at.toLocaleString("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
  return withZone ? `${s} (${zoneLabel(tz)})` : s;
}
export const zoneLabel = (tz: string) => (tz.split("/").pop() ?? tz).replace(/_/g, " ");

// ---------- slots ----------

export type SlotInput = {
  now: Date;
  calendar: Pick<Calendar, "timezone" | "workStart" | "workEnd" | "lunchMinutes" | "workDays">;
  holidays: readonly string[];
  lunchStart: string;
  durationMin: number;
  daysAhead: number;
  clientTimezone: string;
  clientEarliest: string;
  clientLatest: string;
  busy: { start: Date; end: Date }[];
  noticeMinutes?: number;
};

// Every start time a Client may book, in order. Pure, so the booking page and the server's re-check use exactly the same rules.
export function computeSlots(i: SlotInput): Date[] {
  const tz = i.calendar.timezone;
  const dur = i.durationMin;
  const ws = minutesOfTime(i.calendar.workStart), we = minutesOfTime(i.calendar.workEnd);
  const ls = minutesOfTime(i.lunchStart), le = ls + i.calendar.lunchMinutes;
  const ce = minutesOfTime(i.clientEarliest), cl = minutesOfTime(i.clientLatest);
  const earliest = i.now.getTime() + (i.noticeMinutes ?? NOTICE_MINUTES) * 60_000;
  const out: Date[] = [];
  let date = wallClock(i.now, tz).date;
  for (let k = 0, found = 0; k < 90 && found < i.daysAhead; k++, date = addDays(date, 1)) {
    if (!isWorkingDate(i.calendar, date, i.holidays)) continue;
    // A working day counts toward daysAhead once any of its office time is still ahead (so "today" after hours does not)
    if (zonedTime(date, i.calendar.workEnd, tz).getTime() - dur * 60_000 < earliest) continue;
    found++;
    for (let m = ws; m + dur <= we; m += dur) {
      if (i.calendar.lunchMinutes > 0 && m < le && m + dur > ls) continue;
      const start = zonedTime(date, hhmm(m), tz);
      const end = new Date(start.getTime() + dur * 60_000);
      if (start.getTime() < earliest) continue;
      const a = wallClock(start, i.clientTimezone), b = wallClock(new Date(end.getTime() - 60_000), i.clientTimezone);
      if (a.date !== b.date || a.minutes < ce || b.minutes + 1 > cl) continue;
      if (i.busy.some((x) => x.start < end && x.end > start)) continue;
      out.push(start);
    }
  }
  return out;
}

// ---------- settings ----------

export type Settings = Awaited<ReturnType<typeof getSettings>>;
export async function getSettings(db: Db | Prisma.TransactionClient, organizationId: string) {
  const row = await db.discoverySettings.findUnique({ where: { organizationId } });
  return row ?? { organizationId, enabled: false, hostName: "Sarah Khan", hostTitle: "Co-Founder", hostPhotoUrl: "/site/discovery/host.jpg", hostUserId: null, mailboxId: null, dailyCap: 30, backfillDays: 90, backfillFrom: null, daysAhead: 10, lunchStart: "13:00", clientEarliest: "08:00", clientLatest: "20:00", nudgeDays: "2,5", bookedStageId: null, updatedById: null, updatedAt: new Date(0) };
}

export const parseNudgeDays = (raw: string) => [...new Set(raw.split(/[\s,]+/).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 30))].sort((a, b) => a - b).slice(0, 3);

export type SettingsInput = {
  enabled: boolean; hostName: string; hostTitle: string; hostPhotoUrl: string; hostUserId: string | null; mailboxId: string | null; dailyCap: number; backfillDays: number;
  daysAhead: number; lunchStart: string; clientEarliest: string; clientLatest: string; nudgeDays: string; bookedStageId: string | null;
};

export async function saveSettings(db: Db, p: { organizationId: string; actorId: string; input: SettingsInput }) {
  const i = p.input, org = p.organizationId;
  const name = i.hostName.trim().slice(0, 80);
  if (name.length < 2) throw new DiscoveryError("Enter the name Clients see as the host.");
  const photo = i.hostPhotoUrl.trim();
  if (photo && !/^(\/[A-Za-z0-9/_.-]+|https:\/\/[^\s"'<>]+)$/.test(photo)) throw new DiscoveryError("The photo must be a site path like /site/discovery/host.jpg or an https:// address.");
  for (const [v, label] of [[i.lunchStart, "Lunch starts"], [i.clientEarliest, "Earliest time for Clients"], [i.clientLatest, "Latest time for Clients"]] as const) if (!isTimeString(v)) throw new DiscoveryError(`${label}: use a time like 13:00.`);
  if (minutesOfTime(i.clientEarliest) >= minutesOfTime(i.clientLatest)) throw new DiscoveryError("The earliest time for Clients must be before the latest.");
  const int = (v: number, lo: number, hi: number, label: string) => { if (!Number.isInteger(v) || v < lo || v > hi) throw new DiscoveryError(`${label} must be between ${lo} and ${hi}.`); return v; };
  if (i.hostUserId && !(await db.user.findFirst({ where: { id: i.hostUserId, organizationId: org, userType: "EMPLOYEE", active: true } }))) throw new DiscoveryError("Choose an active staff member to take the calls.");
  if (i.mailboxId && !(await db.mailbox.findFirst({ where: { id: i.mailboxId, organizationId: org, active: true, kind: { not: "PERSONAL" } } }))) throw new DiscoveryError("Choose a shared mailbox.");
  if (i.bookedStageId && !(await db.pipelineStage.findFirst({ where: { id: i.bookedStageId, organizationId: org, isWon: false, isLost: false } }))) throw new DiscoveryError("Choose an open pipeline stage.");
  const before = await db.discoverySettings.findUnique({ where: { organizationId: org } });
  const data = {
    enabled: i.enabled, hostName: name, hostTitle: i.hostTitle.trim().slice(0, 80), hostPhotoUrl: photo || null, hostUserId: i.hostUserId || null, mailboxId: i.mailboxId || null,
    dailyCap: int(i.dailyCap, 1, 500, "Daily limit"), backfillDays: int(i.backfillDays, 0, 365, "Past leads (days)"), daysAhead: int(i.daysAhead, 1, 30, "Days offered"),
    lunchStart: i.lunchStart, clientEarliest: i.clientEarliest, clientLatest: i.clientLatest, nudgeDays: parseNudgeDays(i.nudgeDays).join(","), bookedStageId: i.bookedStageId || null, updatedById: p.actorId,
  };
  return { before, after: await db.discoverySettings.upsert({ where: { organizationId: org }, update: data, create: { organizationId: org, ...data } }) };
}

// ---------- who takes the call ----------

export async function hostFor(db: Db, organizationId: string, lead: { assignedToId: string | null }, settings: { hostUserId: string | null }): Promise<string | null> {
  for (const id of [lead.assignedToId, settings.hostUserId]) {
    if (id && (await db.user.findFirst({ where: { id, organizationId, userType: "EMPLOYEE", active: true }, select: { id: true } }))) return id;
  }
  const managers = await usersWithPermission(db, organizationId, "crm.view_all");
  if (!managers.length) return null;
  return (await db.user.findFirst({ where: { id: { in: managers }, active: true, userType: "EMPLOYEE" }, orderBy: { createdAt: "asc" }, select: { id: true } }))?.id ?? null;
}

// ---------- invites ----------

const newToken = () => crypto.randomBytes(18).toString("base64url");
export const isToken = (t: string) => /^[A-Za-z0-9_-]{20,40}$/.test(t);

async function invitable(db: Db, lead: { id: string; organizationId: string; email: string | null; convertedAt: Date | null; stage: { isWon: boolean; isLost: boolean } }) {
  if (!lead.email || lead.convertedAt || lead.stage.isWon || lead.stage.isLost) return false;
  if (await isSuppressed(db, lead.organizationId, lead.email)) return false;
  return !(await db.discoveryInvite.findUnique({ where: { leadId: lead.id }, select: { id: true } }));
}

// Queues an invite for a lead that just came in through the website form. Does nothing when the feature is off.
export async function queueInvite(db: Db, p: { organizationId: string; leadId: string; backfill?: boolean }) {
  const settings = await getSettings(db, p.organizationId);
  if (!settings.enabled) return null;
  const lead = await db.lead.findFirst({ where: { id: p.leadId, organizationId: p.organizationId }, include: { stage: { select: { isWon: true, isLost: true } } } });
  if (!lead || !(await invitable(db, lead))) return null;
  try {
    return await db.discoveryInvite.create({ data: { organizationId: p.organizationId, leadId: lead.id, email: lead.email!, token: newToken(), backfill: p.backfill ?? false } });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return null;
    throw e;
  }
}

// Staff send (or resend after a stop) an invite to one lead by hand. Counts against the daily cap like any invite.
export async function inviteByStaff(db: Db, p: { organizationId: string; leadId: string }) {
  const lead = await db.lead.findFirst({ where: { id: p.leadId, organizationId: p.organizationId }, include: { stage: { select: { isWon: true, isLost: true } } } });
  if (!lead) throw new DiscoveryError("Lead not found.", 404);
  if (!lead.email) throw new DiscoveryError("This lead has no email address.");
  if (lead.convertedAt || lead.stage.isWon || lead.stage.isLost) throw new DiscoveryError("This lead is already won, lost or converted.");
  if (await isSuppressed(db, p.organizationId, lead.email)) throw new DiscoveryError("This person unsubscribed, so they cannot be emailed.");
  const existing = await db.discoveryInvite.findUnique({ where: { leadId: lead.id } });
  if (existing && ["QUEUED", "SENT", "BOOKED"].includes(existing.status)) throw new DiscoveryError("This lead already has an invite.");
  if (existing) return db.discoveryInvite.update({ where: { id: existing.id }, data: { status: "QUEUED", stopReason: null, email: lead.email, failures: 0, nudgesSent: 0, sentAt: null, lastNudgeAt: null } });
  return db.discoveryInvite.create({ data: { organizationId: p.organizationId, leadId: lead.id, email: lead.email, token: newToken() } });
}

export async function stopInvite(db: Db, p: { organizationId: string; inviteId: string }) {
  const r = await db.discoveryInvite.updateMany({ where: { id: p.inviteId, organizationId: p.organizationId, status: { in: ["QUEUED", "SENT"] } }, data: { status: "STOPPED", stopReason: "CANCELLED_BY_STAFF" } });
  if (!r.count) throw new DiscoveryError("Only an invite that is waiting or sent can be stopped.");
}

// The first time the feature runs after being turned on: queue open website leads from the last backfillDays (newest first).
export async function backfill(db: Db, organizationId: string, now: Date) {
  const settings = await getSettings(db, organizationId);
  if (!settings.enabled || settings.backfillFrom) return 0;
  await db.discoverySettings.update({ where: { organizationId }, data: { backfillFrom: now } });
  if (settings.backfillDays <= 0) return 0;
  const source = await db.leadSource.findFirst({ where: { organizationId, name: WEBSITE_SOURCE_NAME }, select: { id: true } });
  if (!source) return 0;
  const leads = await db.lead.findMany({
    where: { organizationId, leadSourceId: source.id, createdAt: { gte: new Date(now.getTime() - settings.backfillDays * DAY) }, email: { not: null }, convertedAt: null, stage: { isWon: false, isLost: false } },
    orderBy: { createdAt: "desc" }, select: { id: true }, take: 2000,
  });
  let n = 0;
  for (const l of leads) if (await queueInvite(db, { organizationId, leadId: l.id, backfill: true })) n++;
  return n;
}

// ---------- tracking ----------

export async function recordOpen(db: Db, token: string, now = new Date()) {
  if (!isToken(token)) return;
  const inv = await db.discoveryInvite.findUnique({ where: { token }, select: { id: true, leadId: true, firstOpenedAt: true, sentAt: true } });
  if (!inv || !inv.sentAt) return;
  await db.discoveryInvite.update({ where: { id: inv.id }, data: { openCount: { increment: 1 }, lastOpenedAt: now, ...(inv.firstOpenedAt ? {} : { firstOpenedAt: now }) } });
  if (!inv.firstOpenedAt) await db.leadActivity.create({ data: { leadId: inv.leadId, kind: "EMAIL", body: "Opened the discovery call invite" } });
}

export async function recordClick(db: Db, token: string, now = new Date()) {
  if (!isToken(token)) return false;
  const inv = await db.discoveryInvite.findUnique({ where: { token }, select: { id: true, leadId: true, firstClickedAt: true, firstOpenedAt: true } });
  if (!inv) return false;
  // A click proves the email was opened, even when the mail app blocked the image
  await db.discoveryInvite.update({ where: { id: inv.id }, data: { clickCount: { increment: 1 }, ...(inv.firstClickedAt ? {} : { firstClickedAt: now }), ...(inv.firstOpenedAt ? {} : { firstOpenedAt: now, lastOpenedAt: now, openCount: { increment: 1 } }) } });
  if (!inv.firstClickedAt) await db.leadActivity.create({ data: { leadId: inv.leadId, kind: "EMAIL", body: "Opened the discovery call booking page" } });
  return true;
}

export async function unsubscribeInvite(db: Db, token: string) {
  if (!isToken(token)) throw new DiscoveryError("This link is not valid.", 404);
  const inv = await db.discoveryInvite.findUnique({ where: { token } });
  if (!inv) throw new DiscoveryError("This link is not valid.", 404);
  if (!(await isSuppressed(db, inv.organizationId, inv.email))) await db.suppressedContact.create({ data: { organizationId: inv.organizationId, email: inv.email, reason: "Unsubscribed from discovery call emails" } });
  if (inv.status === "QUEUED" || inv.status === "SENT") {
    await db.discoveryInvite.update({ where: { id: inv.id }, data: { status: "STOPPED", stopReason: "UNSUBSCRIBED" } });
    await db.leadActivity.create({ data: { leadId: inv.leadId, kind: "EMAIL", body: "Unsubscribed from discovery call emails" } });
  }
  return { email: inv.email };
}

// A reply from the lead to any company mailbox ends the nudges (called from the inbound mail hook).
export async function stopInvitesForReply(db: Db, p: { organizationId: string; from: string }) {
  const invites = await db.discoveryInvite.findMany({ where: { organizationId: p.organizationId, email: { equals: p.from.trim().toLowerCase(), mode: "insensitive" }, status: { in: ["QUEUED", "SENT"] } } });
  for (const inv of invites) {
    await db.discoveryInvite.update({ where: { id: inv.id }, data: { status: "STOPPED", stopReason: "REPLIED" } });
    await db.leadActivity.create({ data: { leadId: inv.leadId, kind: "EMAIL", body: "Replied by email, so the discovery call reminders stopped" } });
  }
  return invites.length;
}

// ---------- links ----------

export const bookingUrl = (token: string, base = appUrl()) => `${base}/site/book/${token}`;
export const clickUrl = (token: string, base = appUrl()) => `${base}/api/site/discovery/c/${token}`;
export const pixelUrl = (token: string, base = appUrl()) => `${base}/api/site/discovery/o/${token}`;
export const unsubscribeUrl = (token: string, base = appUrl()) => `${base}/api/site/discovery/u/${token}`;

// ---------- sending ----------

function topicOf(notes: string | null) {
  const m = /^Topic:\s*([^\n·]+)/m.exec(notes ?? "");
  return m ? m[1].trim().toLowerCase() : "growing your brand";
}

async function sendLeadEmail(db: Db, p: { organizationId: string; key: string; invite: { id: string; token: string; email: string }; vars: Record<string, string>; settings: Settings; now: Date; related: string; buttonUrl: string; attachment?: Attachment; tracked: boolean }) {
  const [{ def, content }, brand] = await Promise.all([systemContent(db, p.organizationId, p.key), brandFor(db, p.organizationId)]);
  const r = renderEmail({
    content: content as TemplateContent, vars: { company_name: brand.company, ...p.vars }, brand, blocks: def.blocks, buttonUrl: p.buttonUrl,
    signature: { name: p.settings.hostName, title: p.settings.hostTitle, photoUrl: p.settings.hostPhotoUrl },
    pixelUrl: p.tracked ? pixelUrl(p.invite.token) : null,
    unsubscribeUrl: p.tracked ? unsubscribeUrl(p.invite.token) : null,
    footerNote: `You are receiving this because you contacted ${brand.company} through our website.`,
  });
  return sendEmail(db, {
    organizationId: p.organizationId, to: p.invite.email, subject: r.subject, text: r.text, html: r.html, relatedType: p.related, relatedId: p.invite.id, now: p.now,
    mailboxId: p.settings.mailboxId, fromName: `${p.settings.hostName}, ${brand.company}`, attachment: p.attachment,
    headers: p.tracked ? { "List-Unsubscribe": `<${unsubscribeUrl(p.invite.token)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : undefined,
  });
}

function companyDayStart(now: Date, tz: string) {
  return zonedTime(wallClock(now, tz).date, "00:00", tz);
}

export type RunSummary = { queued: number; sent: number; nudged: number; reminded: number; stopped: number; failed: number; skipped: string | null };

async function stopWhy(db: Db, inv: { organizationId: string; email: string; leadId: string }) {
  const lead = await db.lead.findUnique({ where: { id: inv.leadId }, include: { stage: { select: { isWon: true, isLost: true } } } });
  if (!lead) return "LOST";
  if (lead.convertedAt || lead.stage.isWon) return "WON";
  if (lead.stage.isLost) return "LOST";
  if (await isSuppressed(db, inv.organizationId, inv.email)) return "UNSUBSCRIBED";
  return null;
}

// One pass for one organization: backfill once, send queued invites, nudges and reminders. Safe to run every few minutes.
export async function processOrganization(db: Db, organizationId: string, now = new Date()): Promise<RunSummary> {
  const out: RunSummary = { queued: 0, sent: 0, nudged: 0, reminded: 0, stopped: 0, failed: 0, skipped: null };
  const settings = await getSettings(db, organizationId);
  // Reminders for calls already booked go out even if the feature was switched off afterwards
  out.reminded = await sendReminders(db, organizationId, settings, now);
  if (!settings.enabled) { out.skipped = "Discovery call invites are turned off."; return out; }
  out.queued = await backfill(db, organizationId, now);
  const { calendar } = await getWorkingContext(db, organizationId);
  const usedToday = await db.emailMessage.count({ where: { organizationId, relatedType: RELATED, createdAt: { gte: companyDayStart(now, calendar.timezone) } } });
  let room = settings.dailyCap - usedToday;

  const handle = async (inv: { id: string; token: string; email: string; leadId: string; organizationId: string; failures: number }, kind: "invite" | "nudge", nudgesSent: number): Promise<"stop" | "sent" | "failed" | "halt"> => {
    const why = await stopWhy(db, inv);
    if (why) { await db.discoveryInvite.update({ where: { id: inv.id }, data: { status: "STOPPED", stopReason: why } }); out.stopped++; return "stop"; }
    const lead = (await db.lead.findUnique({ where: { id: inv.leadId } }))!;
    const vars = { first_name: firstName(lead.name) || "there", lead_company: lead.company || "your brand", topic: topicOf(lead.notes), host_name: settings.hostName, host_first_name: firstName(settings.hostName), link: clickUrl(inv.token) };
    let m;
    try {
      m = await sendLeadEmail(db, { organizationId, key: kind === "invite" ? "discovery_invite" : "discovery_nudge", invite: inv, vars, settings, now, related: RELATED, buttonUrl: clickUrl(inv.token), tracked: true });
    } catch (e) {
      if (!(e instanceof MailError)) throw e;
      if (/limit/i.test(e.message)) { out.skipped = e.message; return "halt"; }
      await db.discoveryInvite.update({ where: { id: inv.id }, data: { status: "STOPPED", stopReason: "NO_EMAIL" } });
      out.stopped++;
      return "stop";
    }
    if (m.status === "NOT_CONFIGURED") { await db.emailMessage.delete({ where: { id: m.id } }); out.skipped = "Email is not connected, so nothing was sent."; return "halt"; }
    if (m.status !== "SENT") {
      out.failed++;
      const failures = inv.failures + 1;
      await db.discoveryInvite.update({ where: { id: inv.id }, data: failures >= 3 ? { failures, status: kind === "invite" ? "FAILED" : "STOPPED", stopReason: "SEND_FAILED" } : { failures } });
      return "failed";
    }
    if (kind === "invite") {
      await db.discoveryInvite.update({ where: { id: inv.id }, data: { status: "SENT", sentAt: now, emailMessageId: m.id, failures: 0 } });
      await db.leadActivity.create({ data: { leadId: lead.id, kind: "EMAIL", body: `Discovery call invite sent from ${settings.hostName}` } });
      out.sent++;
    } else {
      await db.discoveryInvite.update({ where: { id: inv.id }, data: { nudgesSent: nudgesSent + 1, lastNudgeAt: now, failures: 0 } });
      await db.leadActivity.create({ data: { leadId: lead.id, kind: "EMAIL", body: `Discovery call reminder ${nudgesSent + 1} sent` } });
      out.nudged++;
    }
    await db.lead.update({ where: { id: lead.id }, data: { lastContactAt: now } });
    return "sent";
  };

  // New leads first, then past leads (newest first)
  const queued = await db.discoveryInvite.findMany({ where: { organizationId, status: "QUEUED" }, orderBy: [{ backfill: "asc" }, { createdAt: "desc" }], take: BATCH });
  for (const inv of queued) {
    if (room <= 0) { out.skipped = `Daily limit of ${settings.dailyCap} invites reached; the rest go out tomorrow.`; break; }
    const r = await handle(inv, "invite", 0);
    if (r === "halt") return out;
    if (r === "sent" || r === "failed") room--;
  }
  const days = parseNudgeDays(settings.nudgeDays);
  if (days.length) {
    const sent = await db.discoveryInvite.findMany({ where: { organizationId, status: "SENT", nudgesSent: { lt: days.length } }, orderBy: { sentAt: "asc" }, take: 200 });
    for (const inv of sent) {
      const due = inv.sentAt!.getTime() + days[inv.nudgesSent] * DAY;
      if (due > now.getTime()) continue;
      if (room <= 0) { out.skipped ??= `Daily limit of ${settings.dailyCap} reached; reminders continue tomorrow.`; break; }
      const r = await handle(inv, "nudge", inv.nudgesSent);
      if (r === "halt") return out;
      if (r === "sent" || r === "failed") room--;
    }
  }
  return out;
}

export async function runDiscovery(db: Db, o: { now?: Date; organizationId?: string } = {}) {
  const now = o.now ?? new Date();
  const orgs = await db.discoverySettings.findMany({ where: o.organizationId ? { organizationId: o.organizationId } : {}, select: { organizationId: true } });
  const out: (RunSummary & { organizationId: string })[] = [];
  for (const { organizationId } of orgs) out.push({ organizationId, ...(await processOrganization(db, organizationId, now)) });
  return out;
}

// ---------- booking ----------

async function busyFor(db: Db | Prisma.TransactionClient, hostId: string, from: Date, to: Date, exceptBookingId?: string) {
  const [bookings, meetings] = await Promise.all([
    db.discoveryBooking.findMany({ where: { hostId, status: "BOOKED", startsAt: { gte: new Date(from.getTime() - DAY), lte: to }, ...(exceptBookingId ? { id: { not: exceptBookingId } } : {}) }, select: { startsAt: true, durationMin: true, meetingId: true } }),
    db.meeting.findMany({ where: { hostId, status: { in: ["SCHEDULED", "LIVE"] }, scheduledAt: { gte: new Date(from.getTime() - DAY), lte: to } }, select: { id: true, scheduledAt: true, durationMin: true } }),
  ]);
  const own = new Set(bookings.map((b) => b.meetingId).filter(Boolean));
  return [
    ...bookings.map((b) => ({ start: b.startsAt, end: new Date(b.startsAt.getTime() + b.durationMin * 60_000) })),
    ...meetings.filter((m) => !own.has(m.id)).map((m) => ({ start: m.scheduledAt!, end: new Date(m.scheduledAt!.getTime() + m.durationMin * 60_000) })),
  ];
}

export type BookingView = {
  token: string; leadFirstName: string; leadName: string; leadEmail: string; company: string | null; defaultTimezone: string; companyTimezone: string;
  host: { name: string; title: string; photoUrl: string | null }; brand: string;
  active: { id: string; startsAt: string; durationMin: number; clientTimezone: string; joinUrl: string | null } | null;
  slots: Record<number, string[]>; // duration -> ISO start times, before the Client's waking-hours filter
  clientEarliest: string; clientLatest: string;
  closed: string | null; // why booking is not possible (stopped invite, feature off)
};

export async function bookingView(db: Db, token: string, now = new Date()): Promise<BookingView | null> {
  if (!isToken(token)) return null;
  const inv = await db.discoveryInvite.findUnique({ where: { token }, include: { bookings: { where: { status: "BOOKED" }, orderBy: { startsAt: "desc" }, take: 1 } } });
  if (!inv) return null;
  const lead = await db.lead.findUnique({ where: { id: inv.leadId }, include: { stage: { select: { isWon: true, isLost: true } } } });
  if (!lead) return null;
  const settings = await getSettings(db, inv.organizationId);
  const { calendar, holidayDates } = await getWorkingContext(db, inv.organizationId);
  const brand = await brandFor(db, inv.organizationId);
  const active = inv.bookings[0] ?? null;
  const meeting = active?.meetingId ? await db.meeting.findUnique({ where: { id: active.meetingId }, select: { joinToken: true, status: true } }) : null;
  const tz = validTimezone(lead.timezone) ? lead.timezone : calendar.timezone;
  const closed = inv.status === "STOPPED" && inv.stopReason === "UNSUBSCRIBED" ? "You unsubscribed from these emails." : (lead.stage.isLost ? "This invitation is no longer open." : null);
  const slots: Record<number, string[]> = {};
  if (!closed) {
    const hostId = active?.hostId ?? (await hostFor(db, inv.organizationId, lead, settings));
    const busy = hostId ? await busyFor(db, hostId, now, new Date(now.getTime() + 45 * DAY), active?.id) : [];
    // The page re-filters by the time zone the visitor's browser reports; the server re-checks on booking
    for (const d of DURATIONS) slots[d] = computeSlots({ now, calendar, holidays: holidayDates, lunchStart: settings.lunchStart, durationMin: d, daysAhead: settings.daysAhead, clientTimezone: calendar.timezone, clientEarliest: "00:00", clientLatest: "24:00", busy }).map((s) => s.toISOString());
  }
  return {
    token, leadFirstName: firstName(lead.name) || lead.name, leadName: lead.name, leadEmail: lead.email ?? inv.email, company: lead.company, defaultTimezone: tz, companyTimezone: calendar.timezone,
    host: { name: settings.hostName, title: settings.hostTitle, photoUrl: settings.hostPhotoUrl }, brand: brand.company,
    active: active ? { id: active.id, startsAt: active.startsAt.toISOString(), durationMin: active.durationMin, clientTimezone: active.clientTimezone, joinUrl: meeting && meeting.status !== "CANCELLED" ? guestLink(appUrl(), meeting.joinToken) : null } : null,
    slots, closed, clientEarliest: settings.clientEarliest, clientLatest: settings.clientLatest,
  };
}

export type BookInput = { startsAt: string; durationMin: number; timezone: string; note?: string; whatsapp?: string; name?: string };

function ics(p: { uid: string; start: Date; durationMin: number; title: string; description: string; url: string; organizer: string; attendee: string; method: "REQUEST" | "CANCEL"; sequence: number; now: Date }) {
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Hifi One//Discovery calls//EN", "CALSCALE:GREGORIAN", `METHOD:${p.method}`, "BEGIN:VEVENT",
    `UID:${p.uid}`, `SEQUENCE:${p.sequence}`, `DTSTAMP:${f(p.now)}`, `DTSTART:${f(p.start)}`, `DTEND:${f(new Date(p.start.getTime() + p.durationMin * 60_000))}`,
    `SUMMARY:${esc(p.title)}`, `DESCRIPTION:${esc(p.description)}`, `LOCATION:${esc(p.url)}`, `URL:${p.url}`,
    `ORGANIZER;CN=${esc(p.organizer)}:mailto:${p.attendee}`, `STATUS:${p.method === "CANCEL" ? "CANCELLED" : "CONFIRMED"}`, "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}

const durationText = (m: number) => `${m} minutes`;

// Books (or moves) the call for the invite behind `token`. Everything the page sent is checked again here.
export async function book(db: Db, token: string, input: BookInput, now = new Date()) {
  if (!isToken(token)) throw new DiscoveryError("This booking link is not valid.", 404);
  if (!(DURATIONS as readonly number[]).includes(input.durationMin)) throw new DiscoveryError("Choose 15 or 30 minutes.");
  if (!validTimezone(input.timezone)) throw new DiscoveryError("Choose your time zone.");
  const start = new Date(input.startsAt);
  if (Number.isNaN(start.getTime())) throw new DiscoveryError("Choose a time.");
  const note = (input.note ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, 1000) || null;
  const whatsapp = (input.whatsapp ?? "").replace(/[^\d+ ()-]/g, "").trim().slice(0, 30) || null;

  const res = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "DiscoveryInvite" WHERE token = ${token} FOR UPDATE`;
    const inv = await tx.discoveryInvite.findUnique({ where: { token }, include: { bookings: { where: { status: "BOOKED" } } } });
    if (!inv) throw new DiscoveryError("This booking link is not valid.", 404);
    if (inv.status === "STOPPED" && inv.stopReason === "UNSUBSCRIBED") throw new DiscoveryError("You unsubscribed from these emails, so this link no longer books calls.");
    const lead = await tx.lead.findUniqueOrThrow({ where: { id: inv.leadId }, include: { stage: true } });
    if (lead.stage.isLost) throw new DiscoveryError("This invitation is no longer open.");
    const settings = await getSettings(tx, inv.organizationId);
    const previous = inv.bookings[0] ?? null;
    const hostId = previous?.hostId ?? (await hostFor(db, inv.organizationId, lead, settings));
    if (!hostId) throw new DiscoveryError("Booking is not available right now. Please reply to our email instead.", 503);
    // Serialise bookings per host, so two Clients can never take the same time
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${hostId} FOR UPDATE`;
    const { calendar, holidayDates } = await getWorkingContext(db, inv.organizationId);
    const busy = await busyFor(tx, hostId, now, new Date(now.getTime() + 45 * DAY), previous?.id);
    const ok = computeSlots({ now, calendar, holidays: holidayDates, lunchStart: settings.lunchStart, durationMin: input.durationMin, daysAhead: settings.daysAhead, clientTimezone: input.timezone, clientEarliest: settings.clientEarliest, clientLatest: settings.clientLatest, busy }).some((s) => s.getTime() === start.getTime());
    if (!ok) throw new DiscoveryError("Sorry, that time was just taken or is no longer available. Please choose another.", 409);
    // The old booking hands its meeting to the new one (meetingId is unique), so the guest link the Client has keeps working
    if (previous) await tx.discoveryBooking.update({ where: { id: previous.id }, data: { status: "CANCELLED", cancelledBy: "RESCHEDULED", meetingId: null } });
    const title = `Discovery call: ${lead.name}${lead.company ? ` (${lead.company})` : ""}`;
    const meeting = previous?.meetingId
      ? await tx.meeting.update({ where: { id: previous.meetingId }, data: { scheduledAt: start, durationMin: input.durationMin, status: "SCHEDULED", title } })
      : await createMeeting(tx as unknown as Db, { organizationId: inv.organizationId, hostId, title, purpose: "DISCOVERY", scheduledAt: start.toISOString(), durationMin: input.durationMin, agenda: note ? `Their note: ${note}` : null });
    const booking = await tx.discoveryBooking.create({ data: { organizationId: inv.organizationId, inviteId: inv.id, leadId: lead.id, hostId, meetingId: meeting.id, startsAt: start, durationMin: input.durationMin, clientTimezone: input.timezone, note, whatsapp } });
    await tx.discoveryInvite.update({ where: { id: inv.id }, data: { status: "BOOKED", stopReason: null } });
    const when = formatWhen(start, calendar.timezone);
    await tx.leadActivity.create({ data: { leadId: lead.id, kind: "APPOINTMENT", body: `${previous ? "Moved the discovery call to" : "Booked a discovery call:"} ${when}, ${durationText(input.durationMin)}${note ? `\n\nTheir note: ${note}` : ""}${whatsapp ? `\nWhatsApp: ${whatsapp}` : ""}` } });
    // Move the lead forward to the "call booked" stage, never backwards
    if (settings.bookedStageId && settings.bookedStageId !== lead.stageId) {
      const target = await tx.pipelineStage.findFirst({ where: { id: settings.bookedStageId, organizationId: inv.organizationId } });
      if (target && target.sortOrder > lead.stage.sortOrder) {
        await tx.lead.update({ where: { id: lead.id }, data: { stageId: target.id, stageChangedAt: now } });
        await tx.leadActivity.create({ data: { leadId: lead.id, kind: "STAGE_CHANGE", body: `${lead.stage.name} → ${target.name} (discovery call booked)` } });
      }
    }
    if (!lead.assignedToId) await tx.lead.update({ where: { id: lead.id }, data: { assignedToId: hostId } });
    return { inv, lead, booking, meeting, hostId, settings, rescheduled: Boolean(previous), companyTz: calendar.timezone };
  });

  await afterBooking(db, res, now);
  return { bookingId: res.booking.id, startsAt: res.booking.startsAt.toISOString(), joinUrl: guestLink(appUrl(), res.meeting.joinToken) };
}

async function afterBooking(db: Db, r: { inv: { id: string; token: string; email: string; organizationId: string }; lead: { id: string; name: string; company: string | null }; booking: { id: string; startsAt: Date; durationMin: number; clientTimezone: string; note: string | null }; meeting: { id: string; joinToken: string; title: string }; hostId: string; settings: Settings; rescheduled: boolean; companyTz: string }, now: Date) {
  const org = r.inv.organizationId;
  const join = guestLink(appUrl(), r.meeting.joinToken);
  const host = await db.user.findUnique({ where: { id: r.hostId }, select: { id: true, name: true, email: true } });
  const brand = await brandFor(db, org);
  const event = (attendee: string) => ics({ uid: `discovery-${r.meeting.id}@hifi-one`, start: r.booking.startsAt, durationMin: r.booking.durationMin, title: `${brand.company}: discovery call with ${r.settings.hostName}`, description: `Join: ${join}`, url: join, organizer: r.settings.hostName, attendee, method: "REQUEST", sequence: Math.floor(now.getTime() / 1000) % 100000, now });
  const vars = { first_name: firstName(r.lead.name) || "there", host_name: r.settings.hostName, when: formatWhen(r.booking.startsAt, r.booking.clientTimezone), duration: durationText(r.booking.durationMin), link: join, manage_link: bookingUrl(r.inv.token) };
  try {
    await sendLeadEmail(db, { organizationId: org, key: "discovery_booked", invite: r.inv, vars, settings: r.settings, now, related: RELATED_BOOKING, buttonUrl: join, tracked: false, attachment: { filename: "discovery-call.ics", content: Buffer.from(event(r.inv.email)), contentType: "text/calendar; method=REQUEST; charset=utf-8" } });
  } catch (e) { console.error("Discovery booking confirmation not sent:", e instanceof Error ? e.message : e); }
  const verb = r.rescheduled ? "moved their discovery call" : "booked a discovery call";
  const staffWhen = formatWhen(r.booking.startsAt, r.companyTz);
  const link = `/leads/${r.lead.id}`;
  const managers = await usersWithPermission(db, org, "crm.view_all");
  await notifyMany(db, [...new Set([r.hostId, ...managers])], { kind: "discovery.booked", title: `${r.lead.name} ${verb}`, body: `${staffWhen}, ${durationText(r.booking.durationMin)}${r.lead.company ? ` · ${r.lead.company}` : ""}`, link, dedupeKey: `discovery-booked:${r.booking.id}` });
  if (host?.email) {
    const { sendTemplateQuietly } = await import("./email-template-store");
    await sendTemplateQuietly(db, {
      organizationId: org, key: "discovery_booked_staff", to: host.email, relatedType: "MEETING", relatedId: r.meeting.id, buttonUrl: `${appUrl()}${link}`,
      vars: { first_name: firstName(host.name), lead_name: r.lead.name, lead_company: r.lead.company ?? "", event: verb, when: staffWhen, duration: durationText(r.booking.durationMin), note: r.booking.note ?? "" },
      attachment: { filename: "discovery-call.ics", content: Buffer.from(event(host.email)), contentType: "text/calendar; method=REQUEST; charset=utf-8" },
    });
  }
}

// The Client cancels from their booking page.
export async function cancelByClient(db: Db, token: string, now = new Date()) {
  if (!isToken(token)) throw new DiscoveryError("This booking link is not valid.", 404);
  const inv = await db.discoveryInvite.findUnique({ where: { token }, include: { bookings: { where: { status: "BOOKED" } } } });
  const b = inv?.bookings[0];
  if (!inv || !b) throw new DiscoveryError("There is no booked call to cancel.");
  await closeBooking(db, { booking: b, status: "CANCELLED", by: "CLIENT", now });
  await db.discoveryInvite.update({ where: { id: inv.id }, data: { status: "SENT" } });
  const lead = await db.lead.findUnique({ where: { id: inv.leadId }, select: { id: true, name: true } });
  const managers = await usersWithPermission(db, inv.organizationId, "crm.view_all");
  if (lead) await notifyMany(db, [...new Set([b.hostId, ...managers])], { kind: "discovery.cancelled", title: `${lead.name} cancelled their discovery call`, link: `/leads/${lead.id}`, dedupeKey: `discovery-cancelled:${b.id}` });
}

async function closeBooking(db: Db, p: { booking: { id: string; leadId: string; meetingId: string | null; startsAt: Date }; status: "CANCELLED" | "ATTENDED" | "NO_SHOW"; by?: "CLIENT" | "STAFF"; now: Date }) {
  await db.discoveryBooking.update({ where: { id: p.booking.id }, data: { status: p.status, cancelledBy: p.status === "CANCELLED" ? p.by : null } });
  if (p.status === "CANCELLED" && p.booking.meetingId) await db.meeting.updateMany({ where: { id: p.booking.meetingId, status: "SCHEDULED" }, data: { status: "CANCELLED" } });
  const text = p.status === "CANCELLED" ? `Discovery call cancelled${p.by === "CLIENT" ? " by the Client" : ""}` : p.status === "ATTENDED" ? "Attended the discovery call" : "Did not join the discovery call (no-show)";
  await db.leadActivity.create({ data: { leadId: p.booking.leadId, kind: "MEETING", body: text } });
}

// Staff mark the outcome of a call, or cancel it.
export async function setOutcome(db: Db, p: { organizationId: string; bookingId: string; status: "CANCELLED" | "ATTENDED" | "NO_SHOW"; now?: Date }) {
  const now = p.now ?? new Date();
  const b = await db.discoveryBooking.findFirst({ where: { id: p.bookingId, organizationId: p.organizationId } });
  if (!b) throw new DiscoveryError("Booking not found.", 404);
  if (p.status === "CANCELLED" ? b.status !== "BOOKED" : !["BOOKED", "ATTENDED", "NO_SHOW"].includes(b.status)) throw new DiscoveryError("This call cannot be changed that way.");
  if (p.status !== "CANCELLED" && b.startsAt > now) throw new DiscoveryError("Mark attendance after the call's start time.");
  await closeBooking(db, { booking: b, status: p.status, by: "STAFF", now });
  if (p.status === "CANCELLED") await db.discoveryInvite.update({ where: { id: b.inviteId }, data: { status: "SENT" } });
  return b;
}

async function sendReminders(db: Db, organizationId: string, settings: Settings, now: Date) {
  let n = 0;
  const soon = await db.discoveryBooking.findMany({ where: { organizationId, status: "BOOKED", startsAt: { gt: now, lte: new Date(now.getTime() + DAY) } }, include: { invite: true } });
  for (const b of soon) {
    const left = b.startsAt.getTime() - now.getTime();
    const which = left <= 3_600_000 ? (b.reminded1At ? null : "1h") : (b.reminded24At || b.createdAt.getTime() > b.startsAt.getTime() - DAY ? null : "24h");
    if (!which) continue;
    // Claim before sending so two runners never both remind
    const claim = await db.discoveryBooking.updateMany({ where: { id: b.id, ...(which === "1h" ? { reminded1At: null } : { reminded24At: null }) }, data: which === "1h" ? { reminded1At: now } : { reminded24At: now } });
    if (!claim.count) continue;
    if (which === "1h" && b.createdAt.getTime() > now.getTime() - 3_600_000) continue; // booked within the last hour: they just got the confirmation
    const lead = await db.lead.findUnique({ where: { id: b.leadId }, select: { name: true } });
    const meeting = b.meetingId ? await db.meeting.findUnique({ where: { id: b.meetingId }, select: { joinToken: true } }) : null;
    if (!lead || !meeting) continue;
    try {
      await sendLeadEmail(db, {
        organizationId, key: "discovery_reminder", invite: b.invite, settings, now, related: RELATED_BOOKING, buttonUrl: guestLink(appUrl(), meeting.joinToken), tracked: false,
        vars: { first_name: firstName(lead.name) || "there", host_name: settings.hostName, when: formatWhen(b.startsAt, b.clientTimezone), starts_in: which === "1h" ? "in 1 hour" : "tomorrow", duration: durationText(b.durationMin), link: guestLink(appUrl(), meeting.joinToken), manage_link: bookingUrl(b.invite.token) },
      });
      n++;
    } catch (e) { if (!(e instanceof MailError)) throw e; }
    await notifyMany(db, [b.hostId], { kind: "discovery.soon", title: `Discovery call with ${lead.name} ${which === "1h" ? "in 1 hour" : "tomorrow"}`, link: `/meetings/${b.meetingId}`, dedupeKey: `discovery-soon:${b.id}:${which}` });
  }
  return n;
}

// ---------- the staff list ----------

export type Funnel = { sent: number; opened: number; clicked: number; booked: number; attended: number };
export async function funnel(db: Db, where: Prisma.DiscoveryInviteWhereInput): Promise<Funnel> {
  const base = { ...where, sentAt: { not: null } };
  const [sent, opened, clicked, booked, attended] = await Promise.all([
    db.discoveryInvite.count({ where: base }),
    db.discoveryInvite.count({ where: { ...base, firstOpenedAt: { not: null } } }),
    db.discoveryInvite.count({ where: { ...base, firstClickedAt: { not: null } } }),
    db.discoveryInvite.count({ where: { ...base, bookings: { some: {} } } }),
    db.discoveryInvite.count({ where: { ...base, bookings: { some: { status: "ATTENDED" } } } }),
  ]);
  return { sent, opened, clicked, booked, attended };
}
