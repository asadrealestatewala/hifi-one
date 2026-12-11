import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { setTransportForTests, type Outgoing } from "./mailer";
import { submitContact } from "./site-forms";
import {
  DiscoveryError, book, bookingView, cancelByClient, inviteByStaff, processOrganization, queueInvite, recordClick, recordOpen, saveSettings, setOutcome,
  stopInvitesForReply, unsubscribeInvite, type SettingsInput,
} from "./discovery";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://hifi:hifi_local_dev@localhost:54329/hifi_one_test";
const db = new PrismaClient({ datasourceUrl: url });
const sent: Outgoing[] = [];
let n = 0;
const DAY = 86_400_000;
let org: string, manager: string, agent: string, newStage: string, bookedStage: string, lostStage: string;
// Friday 11 Dec 2026, 18:00 PKT
const NOW = new Date("2026-12-11T13:00:00Z");
const settings = (over: Partial<SettingsInput> = {}): SettingsInput => ({
  enabled: true, hostName: "Sarah Khan", hostTitle: "Co-Founder", hostPhotoUrl: "/site/discovery/host.jpg", hostUserId: null, mailboxId: null, dailyCap: 30, backfillDays: 90,
  daysAhead: 10, lunchStart: "13:00", clientEarliest: "08:00", clientLatest: "20:00", nudgeDays: "2,5", bookedStageId: null, ...over,
});
const contact = (email: string, name = "Emma Clarke") => submitContact(db, { name, email, company: "Bloom Skincare", topic: "Social media growth", message: "We want more Instagram sales." });
const inviteOf = (email: string) => db.discoveryInvite.findFirstOrThrow({ where: { email } });

beforeAll(async () => {
  await db.$executeRawUnsafe('TRUNCATE "DiscoveryBooking","DiscoveryInvite","DiscoverySettings","Meeting","SuppressedContact","EmailTemplate","EmailMessage","Notification","LeadActivity","Lead","LeadSource","Contact","PipelineStage","WorkingCalendar","PublicHoliday","CompanyProfile","RolePermission","Permission","UserRole","Role","User","Organization" CASCADE');
  org = (await db.organization.create({ data: { name: "Hifi", createdAt: new Date("2026-01-01") } })).id;
  await db.companyProfile.create({ data: { organizationId: org, isDefault: true, legalName: "Hifi Marketing and Technologies", timezone: "Asia/Karachi", website: "hifimarketing.co" } });
  newStage = (await db.pipelineStage.create({ data: { organizationId: org, name: "New", sortOrder: 1 } })).id;
  bookedStage = (await db.pipelineStage.create({ data: { organizationId: org, name: "Discovery call booked", sortOrder: 2 } })).id;
  await db.pipelineStage.create({ data: { organizationId: org, name: "Won", sortOrder: 3, isWon: true } });
  lostStage = (await db.pipelineStage.create({ data: { organizationId: org, name: "Lost", sortOrder: 4, isLost: true } })).id;
  const perm = await db.permission.create({ data: { key: "crm.view_all", description: "x" } });
  const role = await db.role.create({ data: { organizationId: org, key: "SALES_MANAGER", name: "Sales Manager", permissions: { create: { permissionId: perm.id } } } });
  manager = (await db.user.create({ data: { organizationId: org, name: "Umair Qayyum", email: "umair@hifi.test", passwordHash: "x", roles: { create: { roleId: role.id } } } })).id;
  agent = (await db.user.create({ data: { organizationId: org, name: "Shagufta Munir", email: "shagufta@hifi.test", passwordHash: "x" } })).id;
});
beforeEach(() => setTransportForTests({ async send(m) { sent.push(m); return { messageId: `re_${++n}` }; }, async verify() {} }));
afterEach(() => { setTransportForTests(null); sent.length = 0; });
afterAll(async () => { await db.$disconnect(); });

describe("invites", () => {
  it("does nothing while turned off", async () => {
    const r = await contact("off@lead.test", "Off Lead");
    expect(await db.discoveryInvite.count()).toBe(0);
    const out = await processOrganization(db, org, NOW);
    expect(out.sent).toBe(0);
    expect(sent).toHaveLength(0);
    expect(r.leadId).toBeTruthy();
  });

  it("queues past website leads once when turned on, then sends invites signed by the host, with tracking", async () => {
    // a lost lead and an old lead are never invited; the recent open lead from before is
    const lostLead = await contact("lost@lead.test", "Lost Lead");
    await db.lead.update({ where: { id: lostLead.leadId! }, data: { stageId: lostStage } });
    const old = await contact("old@lead.test", "Old Lead");
    await db.lead.update({ where: { id: old.leadId! }, data: { createdAt: new Date(NOW.getTime() - 120 * DAY) } });
    await saveSettings(db, { organizationId: org, actorId: manager, input: settings({ bookedStageId: bookedStage }) });
    const out = await processOrganization(db, org, NOW);
    expect(out.queued).toBe(1);
    expect(out.sent).toBe(1);
    const inv = await inviteOf("off@lead.test");
    expect(inv.backfill).toBe(true);
    expect(inv.status).toBe("SENT");
    expect(sent[0].from).toContain("Sarah Khan");
    expect(sent[0].html).toContain(`/api/site/discovery/o/${inv.token}`);
    expect(sent[0].html).toContain(`/api/site/discovery/c/${inv.token}`);
    expect(sent[0].html).toContain("Co-Founder");
    expect(sent[0].headers?.["List-Unsubscribe"]).toContain(`/api/site/discovery/u/${inv.token}`);
    expect(sent[0].subject).toContain("Off");
    // the second run does not backfill again or resend
    expect((await processOrganization(db, org, NOW)).sent).toBe(0);
    expect(await db.discoveryInvite.count({ where: { email: { in: ["lost@lead.test", "old@lead.test"] } } })).toBe(0);
  });

  it("invites a new contact form lead and records opens and clicks", async () => {
    await contact("emma@bloom.test");
    await processOrganization(db, org, NOW);
    const inv = await inviteOf("emma@bloom.test");
    expect(inv.status).toBe("SENT");
    expect(sent.at(-1)!.text).toContain("social media growth");
    await recordOpen(db, inv.token, NOW);
    await recordOpen(db, inv.token, NOW);
    expect((await inviteOf("emma@bloom.test")).openCount).toBe(2);
    expect(await recordClick(db, inv.token, NOW)).toBe(true);
    const after = await inviteOf("emma@bloom.test");
    expect(after.firstClickedAt).toBeTruthy();
    expect(await db.leadActivity.count({ where: { leadId: inv.leadId, body: { contains: "discovery call" } } })).toBeGreaterThanOrEqual(2);
    // a made-up token records nothing
    expect(await recordClick(db, "x".repeat(24), NOW)).toBe(false);
  });

  it("keeps to the daily limit", async () => {
    await saveSettings(db, { organizationId: org, actorId: manager, input: settings({ dailyCap: 3, bookedStageId: bookedStage }) });
    for (const e of ["a@cap.test", "b@cap.test", "c@cap.test"]) await contact(e, `Cap ${e[0]}`);
    const out = await processOrganization(db, org, NOW);
    expect(out.sent).toBe(1); // two already went out today
    expect(out.skipped).toMatch(/Daily limit/);
    expect(await db.discoveryInvite.count({ where: { status: "QUEUED" } })).toBe(2);
    await saveSettings(db, { organizationId: org, actorId: manager, input: settings({ bookedStageId: bookedStage }) });
    expect((await processOrganization(db, org, NOW)).sent).toBe(2);
  });

  it("nudges on day 2 and stops when the lead replies, is lost or unsubscribes", async () => {
    const out = await processOrganization(db, org, new Date(NOW.getTime() + 2 * DAY + 60_000));
    expect(out.nudged).toBeGreaterThanOrEqual(5);
    expect(sent.some((m) => m.subject.includes("Still keen"))).toBe(true);
    expect(await stopInvitesForReply(db, { organizationId: org, from: "A@CAP.test" })).toBe(1);
    expect((await inviteOf("a@cap.test")).stopReason).toBe("REPLIED");
    const b = await inviteOf("b@cap.test");
    await db.lead.update({ where: { id: b.leadId }, data: { stageId: lostStage } });
    await unsubscribeInvite(db, (await inviteOf("c@cap.test")).token);
    expect(await db.suppressedContact.count({ where: { email: "c@cap.test" } })).toBe(1);
    sent.length = 0;
    await processOrganization(db, org, new Date(NOW.getTime() + 5 * DAY + 60_000));
    expect((await inviteOf("b@cap.test")).stopReason).toBe("LOST");
    expect(sent.map((m) => m.to)).not.toContain("a@cap.test");
    expect(sent.map((m) => m.to)).not.toContain("c@cap.test");
    // an unsubscribed person can no longer book
    await expect(book(db, (await inviteOf("c@cap.test")).token, { startsAt: "2026-12-14T09:00:00Z", durationMin: 30, timezone: "Europe/London" }, NOW)).rejects.toThrow(/unsubscribed/);
  });

  it("lets staff invite a lead by hand, but never one who unsubscribed", async () => {
    const lead = await db.lead.create({ data: { organizationId: org, name: "Hand Lead", email: "hand@lead.test", stageId: newStage } });
    const inv = await inviteByStaff(db, { organizationId: org, leadId: lead.id });
    expect(inv.status).toBe("QUEUED");
    await expect(inviteByStaff(db, { organizationId: org, leadId: lead.id })).rejects.toThrow(/already has an invite/);
    const c = await db.lead.findFirstOrThrow({ where: { email: "c@cap.test" } });
    await expect(inviteByStaff(db, { organizationId: org, leadId: c.id })).rejects.toThrow(/unsubscribed/);
  });
});

describe("booking", () => {
  it("shows the booking page only for a real link", async () => {
    expect(await bookingView(db, "nope")).toBeNull();
    expect(await bookingView(db, "y".repeat(24))).toBeNull();
    const v = (await bookingView(db, (await inviteOf("emma@bloom.test")).token, NOW))!;
    expect(v.host.name).toBe("Sarah Khan");
    expect(v.slots[15].length).toBe(2 * v.slots[30].length);
    expect(v.active).toBeNull();
  });

  it("books a call: meeting, stage, notifications, confirmation with calendar invite, and blocks the slot for others", async () => {
    const inv = await inviteOf("emma@bloom.test");
    const slot = "2026-12-14T09:00:00.000Z"; // 14:00 PKT, 9:00 London
    const r = await book(db, inv.token, { startsAt: slot, durationMin: 30, timezone: "Europe/London", note: "We launched in March", whatsapp: "+44 7700 900000" }, NOW);
    expect(r.joinUrl).toMatch(/\/join\/[a-f0-9]{32}$/);
    const b = await db.discoveryBooking.findUniqueOrThrow({ where: { id: r.bookingId } });
    expect(b.hostId).toBe(manager); // no salesperson, so the first sales manager
    const meeting = await db.meeting.findUniqueOrThrow({ where: { id: b.meetingId! } });
    expect(meeting.purpose).toBe("DISCOVERY");
    expect(meeting.durationMin).toBe(30);
    const lead = await db.lead.findUniqueOrThrow({ where: { id: inv.leadId } });
    expect(lead.stageId).toBe(bookedStage);
    expect(lead.assignedToId).toBe(manager);
    expect((await inviteOf("emma@bloom.test")).status).toBe("BOOKED");
    expect(await db.notification.count({ where: { userId: manager, kind: "discovery.booked" } })).toBe(1);
    const toLead = sent.find((m) => m.to === "emma@bloom.test")!;
    expect(toLead.subject).toContain("Confirmed");
    expect(toLead.attachments?.[0].filename).toBe("discovery-call.ics");
    expect(toLead.attachments?.[0].content.toString()).toContain("DTSTART:20261214T090000Z");
    expect(sent.some((m) => m.to === "umair@hifi.test")).toBe(true);
    // the same host's slot is gone for the next Client
    const other = await inviteOf("hand@lead.test");
    await expect(book(db, other.token, { startsAt: slot, durationMin: 15, timezone: "Europe/London" }, NOW)).rejects.toThrow(/just taken/);
    expect((await bookingView(db, other.token, NOW))!.slots[30]).not.toContain(slot);
  });

  it("refuses times outside office hours or the Client's day, and bad input", async () => {
    const token = (await inviteOf("hand@lead.test")).token;
    await expect(book(db, token, { startsAt: "2026-12-14T08:00:00.000Z", durationMin: 30, timezone: "Asia/Karachi" }, NOW)).rejects.toThrow(/no longer available/); // 13:00 PKT lunch
    await expect(book(db, token, { startsAt: "2026-12-13T05:00:00.000Z", durationMin: 30, timezone: "Asia/Karachi" }, NOW)).rejects.toThrow(/no longer available/); // Sunday
    await expect(book(db, token, { startsAt: "2026-12-14T04:00:00.000Z", durationMin: 30, timezone: "Europe/London" }, NOW)).rejects.toThrow(/no longer available/); // 4 AM in London
    await expect(book(db, token, { startsAt: "2026-12-14T10:00:00.000Z", durationMin: 45, timezone: "Europe/London" }, NOW)).rejects.toThrow(DiscoveryError);
    await expect(book(db, token, { startsAt: "2026-12-14T10:00:00.000Z", durationMin: 30, timezone: "Nowhere/City" }, NOW)).rejects.toThrow(/time zone/);
    await expect(book(db, "z".repeat(24), { startsAt: "2026-12-14T10:00:00.000Z", durationMin: 30, timezone: "Europe/London" }, NOW)).rejects.toThrow(/not valid/);
  });

  it("moves a call to a new time, keeping one meeting, and lets the Client cancel", async () => {
    const inv = await inviteOf("emma@bloom.test");
    const r = await book(db, inv.token, { startsAt: "2026-12-15T10:00:00.000Z", durationMin: 15, timezone: "Europe/London" }, NOW);
    const all = await db.discoveryBooking.findMany({ where: { inviteId: inv.id }, orderBy: { createdAt: "asc" } });
    expect(all.map((b) => [b.status, b.cancelledBy])).toEqual([["CANCELLED", "RESCHEDULED"], ["BOOKED", null]]);
    expect(await db.meeting.count({ where: { purpose: "DISCOVERY" } })).toBe(1);
    expect((await db.meeting.findFirstOrThrow({ where: { purpose: "DISCOVERY" } })).scheduledAt?.toISOString()).toBe("2026-12-15T10:00:00.000Z");
    await cancelByClient(db, inv.token, NOW);
    expect((await db.discoveryBooking.findUniqueOrThrow({ where: { id: r.bookingId } })).status).toBe("CANCELLED");
    expect((await db.meeting.findFirstOrThrow({ where: { purpose: "DISCOVERY" } })).status).toBe("CANCELLED");
    expect((await inviteOf("emma@bloom.test")).status).toBe("SENT");
    await expect(cancelByClient(db, inv.token, NOW)).rejects.toThrow(/no booked call/);
  });

  it("reminds the Client a day and an hour before, once each, and staff record the outcome after the call", async () => {
    const inv = await inviteOf("emma@bloom.test");
    const r = await book(db, inv.token, { startsAt: "2026-12-16T10:00:00.000Z", durationMin: 30, timezone: "Europe/London" }, NOW);
    sent.length = 0;
    const dayBefore = new Date("2026-12-15T10:30:00Z");
    await processOrganization(db, org, dayBefore);
    await processOrganization(db, org, dayBefore);
    expect(sent.filter((m) => m.to === "emma@bloom.test" && m.subject.includes("tomorrow"))).toHaveLength(1);
    await processOrganization(db, org, new Date("2026-12-16T09:15:00Z"));
    expect(sent.filter((m) => m.to === "emma@bloom.test" && m.subject.includes("in 1 hour"))).toHaveLength(1);
    await expect(setOutcome(db, { organizationId: org, bookingId: r.bookingId, status: "ATTENDED", now: new Date("2026-12-16T09:00:00Z") })).rejects.toThrow(/after the call/);
    await setOutcome(db, { organizationId: org, bookingId: r.bookingId, status: "ATTENDED", now: new Date("2026-12-16T10:40:00Z") });
    expect((await db.discoveryBooking.findUniqueOrThrow({ where: { id: r.bookingId } })).status).toBe("ATTENDED");
    // another organization cannot touch it
    const other = (await db.organization.create({ data: { name: "Other" } })).id;
    await expect(setOutcome(db, { organizationId: other, bookingId: r.bookingId, status: "NO_SHOW", now: new Date("2026-12-16T10:40:00Z") })).rejects.toThrow(/not found/);
  });

  it("a salesperson's own lead is booked on their calendar", async () => {
    const lead = await db.lead.create({ data: { organizationId: org, name: "Owned Lead", email: "owned@lead.test", stageId: newStage, assignedToId: agent } });
    const inv = (await queueInvite(db, { organizationId: org, leadId: lead.id }))!;
    const r = await book(db, inv.token, { startsAt: "2026-12-14T09:00:00.000Z", durationMin: 30, timezone: "Europe/London" }, NOW); // the manager's slot, free for the agent
    expect((await db.discoveryBooking.findUniqueOrThrow({ where: { id: r.bookingId } })).hostId).toBe(agent);
  });
});

describe("settings", () => {
  it("rejects bad values", async () => {
    await expect(saveSettings(db, { organizationId: org, actorId: manager, input: settings({ hostName: " " }) })).rejects.toThrow(/name/);
    await expect(saveSettings(db, { organizationId: org, actorId: manager, input: settings({ clientEarliest: "21:00" }) })).rejects.toThrow(/before the latest/);
    await expect(saveSettings(db, { organizationId: org, actorId: manager, input: settings({ hostPhotoUrl: "javascript:alert(1)" }) })).rejects.toThrow(/photo/);
    await expect(saveSettings(db, { organizationId: org, actorId: manager, input: settings({ dailyCap: 0 }) })).rejects.toThrow(/Daily limit/);
    await expect(saveSettings(db, { organizationId: org, actorId: manager, input: settings({ bookedStageId: lostStage }) })).rejects.toThrow(/open pipeline stage/);
  });
});
