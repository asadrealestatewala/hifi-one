"use server";

import { redirect } from "next/navigation";
import { audit, requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { MailError } from "@/lib/mailer";
import { addMember, createMailbox, removeMember, setupStandardMailboxes, updateMailbox } from "@/lib/mailboxes";
import { ensureOnServer, provisionStaffMailbox } from "@/lib/staff-mail";

const s = (f: FormData, k: string) => String(f.get(k) ?? "");
const go = (to: string, kind: "ok" | "error", msg: string): never => redirect(`${to}${to.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}`);

async function companyName(organizationId: string) {
  const p = await db.companyProfile.findFirst({ where: { organizationId, isDefault: true }, select: { tradingName: true, legalName: true } });
  return p?.tradingName || p?.legalName || (await db.organization.findUnique({ where: { id: organizationId }, select: { name: true } }))?.name || "Hifi Marketing";
}

export async function setupStandardAction(): Promise<void> {
  const user = await requirePermission("mail.manage");
  const made = await setupStandardMailboxes(db, { organizationId: user.organizationId, actorId: user.id, companyName: await companyName(user.organizationId) });
  await audit(user, { action: "mailbox.setup_standard", entity: "Mailbox", after: { created: made } });
  go("/settings/mailboxes", "ok", made.length ? `Created ${made.join(", ")}. Add the people who should use each one.` : "The standard mailboxes already exist.");
}

export async function createMailboxAction(formData: FormData): Promise<void> {
  const user = await requirePermission("mail.manage");
  const kind = s(formData, "kind") === "SHARED" ? "SHARED" : "PERSONAL";
  let id: string | null = null;
  try {
    const mb = await createMailbox(db, { organizationId: user.organizationId, actorId: user.id, kind, localPart: s(formData, "localPart"), displayName: s(formData, "displayName"), ownerId: kind === "PERSONAL" ? s(formData, "ownerId") : null });
    await audit(user, { action: "mailbox.create", entity: "Mailbox", entityId: mb.id, after: { address: mb.address, kind: mb.kind, ownerId: mb.ownerId } });
    id = mb.id;
  } catch (e) {
    if (!(e instanceof MailError)) throw e;
    go("/settings/mailboxes", "error", e.message);
  }
  go(`/settings/mailboxes/${id}`, "ok", "Mailbox created.");
}

export async function updateMailboxAction(formData: FormData): Promise<void> {
  const user = await requirePermission("mail.manage");
  const id = s(formData, "id");
  const op = s(formData, "op");
  try {
    const mb = await updateMailbox(db, {
      organizationId: user.organizationId, mailboxId: id,
      ...(op === "deactivate" ? { active: false } : op === "activate" ? { active: true } : { displayName: s(formData, "displayName"), signature: s(formData, "signature") }),
    });
    await audit(user, { action: `mailbox.${op || "update"}`, entity: "Mailbox", entityId: mb.id, after: { displayName: mb.displayName, active: mb.active } });
  } catch (e) {
    if (!(e instanceof MailError)) throw e;
    go(`/settings/mailboxes/${id}`, "error", e.message);
  }
  go(`/settings/mailboxes/${id}`, "ok", op === "deactivate" ? "Mailbox switched off. Its conversations are kept." : op === "activate" ? "Mailbox switched on." : "Saved.");
}

export async function memberAction(formData: FormData): Promise<void> {
  const user = await requirePermission("mail.manage");
  const id = s(formData, "id");
  const userId = s(formData, "userId");
  const op = s(formData, "op");
  try {
    if (op === "remove") await removeMember(db, { organizationId: user.organizationId, mailboxId: id, userId });
    else {
      const canSend = op === "allow-send" ? true : op === "read-only" ? false : s(formData, "canSend") === "on";
      await addMember(db, { organizationId: user.organizationId, mailboxId: id, userId, canSend });
    }
    await audit(user, { action: `mailbox.member.${op || "add"}`, entity: "Mailbox", entityId: id, after: { userId } });
  } catch (e) {
    if (!(e instanceof MailError)) throw e;
    go(`/settings/mailboxes/${id}`, "error", e.message);
  }
  go(`/settings/mailboxes/${id}`, "ok", op === "remove" ? "Removed." : "Saved.");
}

// name@company domain for every active employee who has none yet (and on the mail server, when connected). Safe to run again.
export async function provisionAllAction(): Promise<void> {
  const user = await requirePermission("mail.manage");
  const staff = await db.user.findMany({ where: { organizationId: user.organizationId, userType: "EMPLOYEE", active: true }, select: { id: true, name: true } });
  const made: string[] = [];
  const failed: string[] = [];
  for (const u of staff) {
    try {
      const r = await provisionStaffMailbox(db, { organizationId: user.organizationId, userId: u.id, actorId: user.id });
      if (r.created) made.push(r.mailbox.address);
      if (r.serverStatus === "ERROR") failed.push(`${r.mailbox.address} (${r.serverError})`);
    } catch (e) {
      if (!(e instanceof MailError)) throw e;
      failed.push(`${u.name} (${e.message})`);
    }
  }
  await audit(user, { action: "mailbox.provision_all", entity: "Mailbox", after: { created: made, failed: failed.length } });
  if (failed.length) go("/settings/mailboxes", "error", `${made.length ? `Created ${made.length}. ` : ""}Not finished: ${failed.slice(0, 5).join("; ")}${failed.length > 5 ? ` and ${failed.length - 5} more` : ""}.`);
  go("/settings/mailboxes", "ok", made.length ? `Created ${made.length} mailboxes: ${made.slice(0, 8).join(", ")}${made.length > 8 ? " …" : ""}.` : "Every active employee already has a company mailbox.");
}

export async function serverMailboxAction(formData: FormData): Promise<void> {
  const user = await requirePermission("mail.manage");
  const id = s(formData, "id");
  let r: Awaited<ReturnType<typeof ensureOnServer>> | null = null;
  try {
    r = await ensureOnServer(db, { organizationId: user.organizationId, mailboxId: id });
    await audit(user, { action: "mailbox.server", entity: "Mailbox", entityId: id, after: { serverStatus: r.serverStatus } });
  } catch (e) {
    if (!(e instanceof MailError)) throw e;
    go(`/settings/mailboxes/${id}`, "error", e.message);
  }
  if (r?.serverStatus === "ERROR") go(`/settings/mailboxes/${id}`, "error", `The mail server refused it: ${r.serverError}`);
  go(`/settings/mailboxes/${id}`, "ok", "The mailbox is on the company mail server.");
}
