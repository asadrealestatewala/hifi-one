// Employee mailboxes on the company domain, run from HR: a mailbox is made when HR adds an employee (name@company domain),
// paused when they leave (no sign-in; mail still arrives and their manager is given access to answer it), and re-opened if
// they return. When the company mail server (Mailcow) is connected, each mailbox is also a real mailbox there, so the person
// can use a phone or Outlook with a password they choose. Without it, the mailbox lives in Hifi One only.
import type { PrismaClient } from "@prisma/client";
import { MailError } from "./mailer";
import { createMailbox, mailDomain } from "./mailboxes";
import { MailServerError, mailServer, unusablePassword, type ServerActive } from "./mailcow";
import { notify } from "./notifications";

type Db = PrismaClient;

export const STAFF_MAILBOX_QUOTA_MB = 5120;

// Addresses that belong to the company or to mail standards, never given to a person.
export const RESERVED_LOCAL_PARTS = new Set([
  "abuse", "admin", "administrator", "billing", "careers", "contact", "finance", "hello", "help", "hostmaster", "hr", "info", "jobs", "mailer-daemon",
  "marketing", "no-reply", "noreply", "office", "onboarding", "postmaster", "root", "sales", "security", "support", "team", "webmaster",
]);

const ascii = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s]/g, " ").trim().split(/\s+/).filter(Boolean);

// firstname@, then firstname.lastname@, then firstname.lastname2@ … The first free one wins.
export function proposeLocalPart(name: string, taken: Set<string>): string {
  const words = ascii(name);
  if (!words.length) throw new MailError("The employee's name has no letters to make an address from. Create the mailbox by hand in Settings › Mailboxes.");
  const first = words[0];
  const full = words.length > 1 ? `${first}.${words[words.length - 1]}` : first;
  const free = (c: string) => c.length >= 2 && !taken.has(c) && !RESERVED_LOCAL_PARTS.has(c);
  if (free(first)) return first;
  if (free(full)) return full;
  for (let n = 2; n < 100; n++) if (free(`${full}${n}`)) return `${full}${n}`;
  throw new MailError("No free address could be found for this name. Create the mailbox by hand in Settings › Mailboxes.");
}

export function staffSignature(p: { name: string; designation?: string | null; company: string; website?: string | null }) {
  return [p.name, p.designation, p.company, p.website].map((x) => x?.trim()).filter(Boolean).join("\n");
}

async function companyFor(db: Db, organizationId: string) {
  const prof = await db.companyProfile.findFirst({ where: { organizationId, isDefault: true }, select: { tradingName: true, legalName: true, website: true } });
  const org = prof ? null : await db.organization.findUnique({ where: { id: organizationId }, select: { name: true } });
  return { company: prof?.tradingName || prof?.legalName || org?.name || "Hifi Marketing", website: prof?.website ?? null };
}

const errText = (e: unknown) => (e instanceof Error ? e.message : "Unknown error").slice(0, 300);

// Creates the mailbox on the mail server (when connected) and records the honest result on the Hifi One mailbox.
async function putOnServer(db: Db, mb: { id: string; organizationId: string; address: string; displayName: string }) {
  const server = await mailServer(db, mb.organizationId);
  if (!server) return { serverStatus: null as string | null, serverError: null as string | null };
  const [localPart, domain] = mb.address.split("@");
  let serverStatus = "ACTIVE";
  let serverError: string | null = null;
  try {
    if (!(await server.exists(mb.address))) await server.addMailbox({ localPart, domain, name: mb.displayName, password: unusablePassword(), quotaMb: STAFF_MAILBOX_QUOTA_MB });
  } catch (e) {
    serverStatus = "ERROR";
    serverError = errText(e);
  }
  await db.mailbox.update({ where: { id: mb.id }, data: { serverStatus, serverError, serverSyncedAt: new Date() } });
  return { serverStatus, serverError };
}

// The employee's company mailbox, made if missing. Safe to run again: an existing one is only (re)created on the server.
export async function provisionStaffMailbox(db: Db, p: { organizationId: string; userId: string; actorId: string }) {
  const person = await db.user.findFirst({
    where: { id: p.userId, organizationId: p.organizationId, userType: "EMPLOYEE", active: true },
    select: { id: true, name: true, employeeProfile: { select: { designation: true } } },
  });
  if (!person) throw new MailError("That employee was not found or is inactive.");
  const domain = mailDomain();
  const existing = await db.mailbox.findFirst({ where: { organizationId: p.organizationId, kind: "PERSONAL", ownerId: person.id, address: { endsWith: `@${domain}` } }, orderBy: { createdAt: "asc" } });
  if (existing) {
    const s = existing.serverStatus === "ACTIVE" || existing.serverStatus === "RECEIVE_ONLY" ? { serverStatus: existing.serverStatus, serverError: null } : await putOnServer(db, existing);
    return { mailbox: existing, created: false, ...s };
  }
  const taken = new Set((await db.mailbox.findMany({ where: { address: { endsWith: `@${domain}` } }, select: { address: true } })).map((m) => m.address.split("@")[0]));
  const localPart = proposeLocalPart(person.name, taken);
  const { company, website } = await companyFor(db, p.organizationId);
  const mb = await createMailbox(db, { organizationId: p.organizationId, actorId: p.actorId, kind: "PERSONAL", ownerId: person.id, localPart, displayName: person.name, domain });
  const withSig = await db.mailbox.update({ where: { id: mb.id }, data: { signature: staffSignature({ name: person.name, designation: person.employeeProfile?.designation, company, website }) } });
  return { mailbox: withSig, created: true, ...(await putOnServer(db, withSig)) };
}

// Follows an HR status change. EXITED or INACTIVE: no sign-in on the server, mail keeps arriving. EXITED also gives the line
// manager access in Hifi One so nothing sent to the person goes unanswered. ACTIVE: sign-in allowed again.
export async function followStaffStatus(db: Db, p: { organizationId: string; userId: string; status: "ACTIVE" | "INACTIVE" | "EXITED" }) {
  const boxes = await db.mailbox.findMany({ where: { organizationId: p.organizationId, kind: "PERSONAL", ownerId: p.userId } });
  if (!boxes.length) return { changed: 0, handedTo: null as string | null, errors: [] as string[] };
  const server = await mailServer(db, p.organizationId);
  const active: ServerActive = p.status === "ACTIVE" ? 1 : 2;
  const errors: string[] = [];
  for (const mb of boxes) {
    if (!server || !mb.serverStatus || mb.serverStatus === "ERROR") continue;
    try {
      await server.setActive(mb.address, active);
      await db.mailbox.update({ where: { id: mb.id }, data: { serverStatus: active === 1 ? "ACTIVE" : "RECEIVE_ONLY", serverError: null, serverSyncedAt: new Date() } });
    } catch (e) {
      errors.push(`${mb.address}: ${errText(e)}`);
      await db.mailbox.update({ where: { id: mb.id }, data: { serverError: errText(e), serverSyncedAt: new Date() } });
    }
  }
  let handedTo: string | null = null;
  if (p.status === "EXITED") {
    const person = await db.user.findUnique({ where: { id: p.userId }, select: { name: true, manager: { select: { id: true, name: true, active: true, userType: true, organizationId: true } } } });
    const m = person?.manager;
    if (m && m.active && m.userType === "EMPLOYEE" && m.organizationId === p.organizationId) {
      for (const mb of boxes) {
        await db.mailboxMember.upsert({ where: { mailboxId_userId: { mailboxId: mb.id, userId: m.id } }, create: { mailboxId: mb.id, userId: m.id, canSend: true }, update: { canSend: true } });
      }
      handedTo = m.name;
      await notify(db, m.id, {
        kind: "mail", title: `You now look after ${person!.name}'s mailbox`, body: `${boxes.map((b) => b.address).join(", ")} keeps receiving mail. Answer it from Mailbox.`,
        link: "/mail", dedupeKey: `mail-handover:${p.userId}`,
      });
    }
  }
  return { changed: boxes.length, handedTo, errors };
}

// The owner chooses the password their phone or Outlook uses. Nobody else can set it; Hifi One never stores it.
export async function setMailAppPassword(db: Db, p: { user: { id: string; organizationId: string }; mailboxId: string; password: string; confirm: string }) {
  const mb = await db.mailbox.findFirst({ where: { id: p.mailboxId, organizationId: p.user.organizationId, kind: "PERSONAL", ownerId: p.user.id, active: true } });
  if (!mb) throw new MailError("You can only set the password of your own mailbox.");
  if (mb.serverStatus !== "ACTIVE") throw new MailError("This mailbox is not on the company mail server yet. Ask an administrator.");
  if (p.password.length < 12) throw new MailError("Use at least 12 characters.");
  if (p.password.length > 128) throw new MailError("Use at most 128 characters.");
  if (p.password !== p.confirm) throw new MailError("The two passwords do not match.");
  if (!/[a-z]/i.test(p.password) || !/\d/.test(p.password)) throw new MailError("Use letters and at least one number.");
  const server = await mailServer(db, p.user.organizationId);
  if (!server) throw new MailError("The company mail server is not configured.");
  try {
    await server.setPassword(mb.address, p.password);
  } catch (e) {
    if (e instanceof MailServerError) throw new MailError(e.message);
    throw e;
  }
  return mb;
}

// Settings › Mailboxes: put an existing personal or shared mailbox on the mail server, or retry after an error.
export async function ensureOnServer(db: Db, p: { organizationId: string; mailboxId: string }) {
  const mb = await db.mailbox.findFirst({ where: { id: p.mailboxId, organizationId: p.organizationId, active: true } });
  if (!mb) throw new MailError("Mailbox not found or switched off.");
  if (!mb.address.endsWith(`@${mailDomain()}`)) throw new MailError(`Only addresses on ${mailDomain()} can be on the company mail server.`);
  if (!(await mailServer(db, p.organizationId))) throw new MailError("The company mail server is not configured. Add its API key in Settings › Integrations.");
  return putOnServer(db, mb);
}
