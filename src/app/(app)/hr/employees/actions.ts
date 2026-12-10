"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit, requirePermission, toActor, type SessionUser } from "@/lib/auth";
import { AccountError, createResetLink } from "@/lib/accounts";
import { db } from "@/lib/db";
import { onboardingNotice, startOnboarding } from "@/lib/onboarding";
import { handOverWork } from "@/lib/offboarding";
import { MailError } from "@/lib/mailer";
import { followStaffStatus, provisionStaffMailbox } from "@/lib/staff-mail";
import { StaffError, createStaff, ensureStaffProfile, markVerified, setStaffArchived, setStaffStatus, updateStaff, type StaffInput, type StaffStatus } from "@/lib/staff";

export type StaffFormState = { error?: string; sameName?: boolean; values?: Record<string, string>; roleKeys?: string[]; n?: number; created?: { id: string; name: string; employeeNo: string; link?: string; onboarding?: string; mailbox?: string }; saved?: boolean };
export type LinkState = { link?: string; error?: string };

async function origin() {
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "");
// What was typed, returned with an error so the form shows it again (never the CNIC, which stays server-side)
const kept = (f: FormData, n?: number) => ({ values: Object.fromEntries([...f.entries()].filter(([k, x]) => typeof x === "string" && k !== "identityNumber" && !k.startsWith("$")).map(([k, x]) => [k, String(x)])), roleKeys: f.getAll("roleKeys").map(String), n: (n ?? 0) + 1 });

function readInput(f: FormData): StaffInput {
  const join = str(f, "joinDate");
  if (join && !/^\d{4}-\d{2}-\d{2}$/.test(join)) throw new StaffError("Enter a valid joining date.");
  return {
    name: str(f, "name"), email: str(f, "email"), phone: str(f, "phone"), alternatePhone: str(f, "alternatePhone"), designation: str(f, "designation"),
    departmentId: str(f, "departmentId") || null, employmentType: str(f, "employmentType") || "FULL_TIME", joinDate: join ? new Date(`${join}T00:00:00Z`) : null,
    managerId: str(f, "managerId") || null, notes: str(f, "notes"), identityNumber: str(f, "identityNumber"),
  };
}

export async function createStaffAction(prev: StaffFormState, formData: FormData): Promise<StaffFormState> {
  const user = await requirePermission("hr.manage");
  try {
    const { user: created, profile } = await createStaff(db, {
      organizationId: user.organizationId, actor: toActor(user), roleKeys: formData.getAll("roleKeys").map(String), input: readInput(formData),
      canWriteSensitive: user.permissions.has("hr.view_sensitive"), allowSameName: formData.get("allowSameName") === "on",
    });
    await audit(user, { action: "staff.create", entity: "EmployeeProfile", entityId: profile.id, after: { employeeNo: profile.employeeNo, name: created.name, roles: formData.getAll("roleKeys").map(String), hasEmail: Boolean(created.email), hasPhone: Boolean(created.phone) } });
    let link: string | undefined;
    // Only people who manage sign-in access can hand out a setup link
    if (user.permissions.has("users.manage")) {
      const token = await createResetLink(db, { organizationId: user.organizationId, userId: created.id, createdById: user.id, hours: 72, actor: toActor(user) });
      await audit(user, { action: "user.setup_link", entity: "User", entityId: created.id });
      link = `${await origin()}/reset/${token}`;
    }
    // The account cannot sign in until the person verifies their email with the emailed code and an approver accepts it
    const ob = await startOnboarding(db, { organizationId: user.organizationId, userId: created.id, requestedById: user.id });
    await audit(user, { action: "onboarding.start", entity: "User", entityId: created.id, after: { status: ob.request.status, codeEmail: ob.codeEmail } });
    const mailbox = await staffMailboxFor(user, created.id);
    revalidatePath("/hr/employees");
    return { created: { id: profile.id, name: created.name, employeeNo: profile.employeeNo, link, onboarding: onboardingNotice(ob), mailbox } };
  } catch (e) {
    if (e instanceof StaffError) return { error: e.message, sameName: e.message.includes("same name"), ...kept(formData, prev.n) };
    throw e;
  }
}

export async function updateStaffAction(prev: StaffFormState, formData: FormData): Promise<StaffFormState> {
  const user = await requirePermission("hr.manage");
  const id = str(formData, "id");
  try {
    const r = await updateStaff(db, { organizationId: user.organizationId, profileId: id, input: readInput(formData), canWriteSensitive: user.permissions.has("hr.view_sensitive"), allowSameName: formData.get("allowSameName") === "on" });
    await audit(user, { action: "staff.update", entity: "EmployeeProfile", entityId: id, after: { changed: r.changed, identityChanged: r.identityChanged } });
    revalidatePath(`/hr/employees/${id}`);
    return { saved: true, n: (prev.n ?? 0) + 1 };
  } catch (e) {
    if (e instanceof StaffError) return { error: e.message, sameName: e.message.includes("same name"), ...kept(formData, prev.n) };
    throw e;
  }
}

// Every new employee gets name@company domain. A mailbox problem never stops HR from adding the person; it is reported instead.
async function staffMailboxFor(user: SessionUser, userId: string): Promise<string> {
  try {
    const r = await provisionStaffMailbox(db, { organizationId: user.organizationId, userId, actorId: user.id });
    await audit(user, { action: "mailbox.create", entity: "Mailbox", entityId: r.mailbox.id, after: { address: r.mailbox.address, kind: "PERSONAL", ownerId: userId, auto: true, serverStatus: r.serverStatus } });
    if (r.serverStatus === "ERROR") return `Mailbox ${r.mailbox.address} was made in Hifi One, but the mail server refused it: ${r.serverError} Retry from Settings › Mailboxes.`;
    return r.serverStatus === "ACTIVE" ? `Mailbox ${r.mailbox.address} is ready, in Hifi One and on phones.` : `Mailbox ${r.mailbox.address} is ready in Hifi One.`;
  } catch (e) {
    if (e instanceof MailError) return `No mailbox was made: ${e.message}`;
    throw e;
  }
}

const back = (id: string, k: "error" | "msg", m: string) => redirect(`/hr/employees/${id}?${k}=${encodeURIComponent(m)}`);

export async function staffStatusAction(formData: FormData): Promise<void> {
  const user = await requirePermission("hr.manage");
  const id = str(formData, "id");
  const op = str(formData, "op");
  try {
    if (op === "archive" || op === "restore") {
      await setStaffArchived(db, { organizationId: user.organizationId, profileId: id, archived: op === "archive", actor: toActor(user) });
      await audit(user, { action: `staff.${op}`, entity: "EmployeeProfile", entityId: id });
    } else if (op === "verify_email" || op === "verify_phone") {
      await markVerified(db, { organizationId: user.organizationId, profileId: id, what: op === "verify_email" ? "email" : "phone" });
      await audit(user, { action: `staff.${op}`, entity: "EmployeeProfile", entityId: id });
    } else {
      const status = op as StaffStatus;
      const prof = await setStaffStatus(db, { organizationId: user.organizationId, profileId: id, status, actor: toActor(user) });
      await audit(user, { action: "staff.status", entity: "EmployeeProfile", entityId: id, after: { status } });
      const mail = await followStaffStatus(db, { organizationId: user.organizationId, userId: prof.userId, status });
      if (mail.changed) await audit(user, { action: "mailbox.follow_status", entity: "User", entityId: prof.userId, after: { status, handedTo: mail.handedTo, errors: mail.errors.length } });
      if (mail.errors.length) back(id, "error", `Status saved, but the mail server did not follow: ${mail.errors.join("; ")}`);
    }
  } catch (e) {
    if (e instanceof StaffError) back(id, "error", e.message);
    throw e;
  }
  revalidatePath("/hr/employees");
  back(id, "msg", "Saved.");
}

// Offboarding: hand a person's open projects and tasks to a successor (or leave the tasks unassigned) in one step.
export async function handOverWorkAction(formData: FormData): Promise<void> {
  const user = await requirePermission("hr.manage");
  const id = str(formData, "id");
  const prof = await db.employeeProfile.findFirst({ where: { id, organizationId: user.organizationId }, select: { id: true, userId: true } });
  if (!prof) back(id, "error", "Staff record not found.");
  const mode = str(formData, "mode") === "unassign" ? "unassign" : "reassign";
  const r = await handOverWork(db, { organizationId: user.organizationId, userId: prof!.userId, byUserId: user.id, mode, toUserId: str(formData, "toUserId") || null });
  if (!r.ok) back(id, "error", r.error);
  if (r.ok) {
    await audit(user, { action: "staff.handover", entity: "EmployeeProfile", entityId: id, after: { userId: prof!.userId, mode, toUserId: r.toUserId, projectsManaged: r.managed, teamsLeft: r.left, tasksReassigned: r.reassigned, tasksUnassigned: r.unassigned, errors: r.errors } });
    revalidatePath(`/hr/employees/${id}`);
    revalidatePath("/projects");
    const parts = [r.managed.length ? `${r.managed.length} project${r.managed.length === 1 ? "" : "s"} handed over` : "", r.reassigned ? `${r.reassigned} open task${r.reassigned === 1 ? "" : "s"} reassigned` : "", r.unassigned ? `${r.unassigned} left unassigned for their managers` : ""].filter(Boolean);
    if (r.errors.length) back(id, "error", `Done, except: ${r.errors.map((e) => `${e.project} (${e.error})`).join("; ")}`);
    back(id, "msg", `Work handed over: ${parts.join(", ") || `taken off ${r.left.length} team${r.left.length === 1 ? "" : "s"}`}.`);
  }
}

export async function setupLinkAction(_prev: LinkState, formData: FormData): Promise<LinkState> {
  const user = await requirePermission("users.manage");
  const userId = str(formData, "userId");
  try {
    const token = await createResetLink(db, { organizationId: user.organizationId, userId, createdById: user.id, hours: 72, actor: toActor(user) });
    await audit(user, { action: "user.setup_link", entity: "User", entityId: userId });
    return { link: `${await origin()}/reset/${token}` };
  } catch (e) {
    if (e instanceof AccountError) return { error: e.message };
    throw e;
  }
}

export async function createProfileAction(formData: FormData): Promise<void> {
  const user = await requirePermission("hr.manage");
  let id: string;
  try {
    const prof = await ensureStaffProfile(db, { organizationId: user.organizationId, userId: str(formData, "userId") });
    await audit(user, { action: "staff.create_record", entity: "EmployeeProfile", entityId: prof.id, after: { employeeNo: prof.employeeNo } });
    id = prof.id;
  } catch (e) {
    if (e instanceof StaffError) redirect(`/hr/employees?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/hr/employees/${id}`);
}
