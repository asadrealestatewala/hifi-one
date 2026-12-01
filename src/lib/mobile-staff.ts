// The staff team sections of the mobile app (HR, My team, Approvals). A thin layer over the services the website uses
// (approvals.ts, hr.ts, site-visits.ts, employee-requests.ts, onboarding.ts, monitoring.ts, attendance-report.ts,
// asset-custody.ts, circulars.ts), shaped as plain JSON for the phone. Each function checks the same permission the
// matching web page or action checks, scopes every query to the caller's organisation, and sends the same notifications.
// Audit entries are written by the routes (they need the session), from the `audit` value each write returns.
// Never returned to a phone: CNIC, bank details, documents, monitoring screenshots.
import type { PrismaClient } from "@prisma/client";
import { pendingApprovals, summarise, waitingFor } from "./approvals";
import { attendanceReport, STATE_LABEL, type DayState } from "./attendance-report";
import { AssetError, CONDITIONS, CONDITION_LABEL, issueItem, itemsHeldBy, returnItem } from "./asset-custody";
import { approveRequest, declineRequest } from "./client-requests";
import { CIRCULAR_KINDS, CircularError, circularReport, sendCircular, type CircularAudience } from "./circulars";
import { REQUEST_TYPE_LABEL, RequestError, reviewRequest, type RequestType } from "./employee-requests";
import { HrError, decideLeave, leaveBalances } from "./hr";
import { MonitorError, decideCorrection } from "./monitoring";
import { notify } from "./notifications";
import { OnboardingError, decideOnboarding } from "./onboarding";
import { PHONE_DECISION_PERMISSION } from "./mobile-kind";
import { VISIT_KIND_LABEL, VisitError, decideSiteVisit, type VisitKind } from "./site-visits";
import { getWorkingContext } from "./working-calendar";

type Db = PrismaClient;
export type StaffCaller = { id: string; name: string; organizationId: string; permissions: ReadonlySet<string>; isSuperAdmin: boolean };
export type AuditEntry = { action: string; entity: string; entityId?: string; after?: Record<string, unknown> };

export class MobileStaffError extends Error {}
// The services' own errors carry wording meant for the person; pass it through, and nothing else.
export const staffMessage = (e: unknown): string | null =>
  e instanceof MobileStaffError || e instanceof HrError || e instanceof VisitError || e instanceof RequestError || e instanceof OnboardingError ||
  e instanceof MonitorError || e instanceof AssetError || e instanceof CircularError ? e.message : null;

const need = (u: StaffCaller, p: string) => { if (!u.permissions.has(p)) throw new MobileStaffError("You do not have access to this."); };
const PAGE = 30;

// ---------- Approvals ----------

// Everything waiting for this person, every row (not only the first four the web page shows), and which rows can be decided here.
export async function staffApprovals(db: Db, u: StaffCaller, now = new Date()) {
  const { groups, total } = summarise(await pendingApprovals(db, u, { rows: 50 }));
  return {
    total,
    groups: groups.map((g) => {
      const p = PHONE_DECISION_PERMISSION[g.key];
      return {
        key: g.key, label: g.label, what: g.what, count: g.count, webPath: g.href,
        // decided on the phone only where the website's own action would let this person decide it
        onPhone: !!p && u.permissions.has(p),
        canReview: g.key === "requests",
        rejectNeedsReason: g.key === "visits" || g.key === "onboarding" || g.key === "requests" || g.key === "clientRequests",
        rows: g.rows.map((r) => ({ id: r.id, title: r.title, sub: r.sub ?? null, who: r.who ?? null, waiting: waitingFor(r.since, now) })),
      };
    }),
  };
}

export type PhoneDecision = { kind: string; id: string; decision: "approve" | "reject" | "review"; note?: string };

// One decision from the phone, through the owning service, with the same notification the website sends.
export async function decideOnPhone(db: Db, u: StaffCaller, d: PhoneDecision): Promise<{ audit: AuditEntry; message: string }> {
  const perm = PHONE_DECISION_PERMISSION[d.kind];
  if (!perm) throw new MobileStaffError("Decide this on the website.");
  need(u, perm);
  const note = (d.note ?? "").trim().slice(0, 1000);
  const approve = d.decision === "approve";
  if (d.decision === "review" && d.kind !== "requests") throw new MobileStaffError("Choose approve or reject.");
  const org = u.organizationId;

  if (d.kind === "leave") {
    // decideLeave checks manager or HR; the organisation is checked here first
    if (!(await db.leaveRequest.findFirst({ where: { id: d.id, leaveType: { organizationId: org } }, select: { id: true } }))) throw new MobileStaffError("Request not found.");
    const r = await decideLeave(db, { requestId: d.id, approverId: u.id, approve, note, canApproveAll: u.permissions.has("attendance.view_all") });
    await notify(db, r.userId, { kind: "leave.decision", title: approve ? "Your leave was approved" : "Your leave was not approved", body: `${r.startDate} to ${r.endDate}`, link: "/me/leave", dedupeKey: `leave-decision:${r.id}` });
    return { audit: { action: approve ? "leave.approve" : "leave.reject", entity: "LeaveRequest", entityId: r.id, after: { approve } }, message: approve ? "Approved." : "Rejected." };
  }
  if (d.kind === "visits") {
    const r = await decideSiteVisit(db, { organizationId: org, requestId: d.id, approverId: u.id, approve, note, canDecideAll: u.permissions.has("attendance.view_all") });
    const when = r.startDate === r.endDate ? r.startDate : `${r.startDate} to ${r.endDate}`;
    const what = (VISIT_KIND_LABEL[r.kind as VisitKind] ?? r.kind).toLowerCase();
    await notify(db, r.userId, { kind: "visit.decision", title: approve ? `Your ${what} on ${when} was approved` : `Your ${what} on ${when} was not approved`, body: r.decisionNote ?? undefined, link: "/me/visits", dedupeKey: `visit-decision:${r.id}` });
    return { audit: { action: approve ? "visit.approve" : "visit.reject", entity: "SiteVisitRequest", entityId: r.id, after: { note: r.decisionNote } }, message: approve ? "Approved." : "Rejected. The employee has been told why." };
  }
  if (d.kind === "requests") {
    const decision = d.decision === "review" ? "IN_REVIEW" : approve ? "APPROVED" : "DECLINED";
    if (decision === "DECLINED" && !note) throw new MobileStaffError("Give the reason for declining.");
    const r = await reviewRequest(db, { organizationId: org, requestId: d.id, reviewerId: u.id, decision, note });
    const what = `${(REQUEST_TYPE_LABEL[r.type as RequestType] ?? r.type).toLowerCase()}: ${r.subject}`;
    await notify(db, r.userId, {
      kind: "request.decision",
      title: decision === "IN_REVIEW" ? `HR is looking at your ${what}` : decision === "APPROVED" ? `Your ${what} was approved` : `Your ${what} was declined`,
      body: decision === "IN_REVIEW" ? undefined : r.responseNote ?? undefined, link: "/me/requests", dedupeKey: `request-${decision}:${r.id}`,
    });
    return {
      audit: { action: decision === "IN_REVIEW" ? "request.review" : decision === "APPROVED" ? "request.approve" : "request.decline", entity: "EmployeeRequest", entityId: r.id, after: { note: r.responseNote } },
      message: decision === "IN_REVIEW" ? "Marked as in review. The employee can see you are on it." : decision === "APPROVED" ? "Approved. The employee has been told." : "Declined. The employee has been told why.",
    };
  }
  if (d.kind === "onboarding") {
    const r = await decideOnboarding(db, { organizationId: org, requestId: d.id, actor: { id: u.id, isSuperAdmin: u.isSuperAdmin, permissions: u.permissions }, approve, note });
    return {
      audit: { action: approve ? "onboarding.approve" : "onboarding.reject", entity: "User", entityId: r.userId, after: { requestId: d.id, emailed: r.emailed } },
      message: approve ? "Approved. They can sign in now." : "Rejected. The account is switched off.",
    };
  }
  if (d.kind === "clientRequests") {
    // the project manager, or projects.manage, as on the project page; approving makes a client-visible task
    const who = { organizationId: org, userId: u.id, canManageAll: u.permissions.has("projects.manage") };
    if (approve) {
      const r = await approveRequest(db, { ...who, requestId: d.id });
      if (!r.ok) throw new MobileStaffError(r.error);
      return { audit: { action: "client_request.approve", entity: "ClientRequest", entityId: d.id, after: { taskId: r.value.taskId } }, message: "Accepted. A task was added and the client has been told." };
    }
    const r = await declineRequest(db, { ...who, requestId: d.id, reason: note });
    if (!r.ok) throw new MobileStaffError(r.error);
    return { audit: { action: "client_request.decline", entity: "ClientRequest", entityId: d.id, after: { reason: note.slice(0, 300) } }, message: "Declined. The client has been told why." };
  }
  // corrections
  await decideCorrection(db, { organizationId: org, id: d.id, deciderId: u.id, approve, note });
  return { audit: { action: approve ? "monitoring.correction_approve" : "monitoring.correction_reject", entity: "TimesheetCorrection", entityId: d.id }, message: approve ? "Approved." : "Rejected." };
}

// ---------- Today board (HR: everyone; a manager: their own reports) ----------

const GROUPS: { key: string; label: string; states: DayState[] }[] = [
  { key: "late", label: "Late", states: ["LATE"] },
  { key: "absent", label: "Absent", states: ["ABSENT"] },
  { key: "notIn", label: "Not in yet", states: ["UPCOMING"] },
  { key: "in", label: "In", states: ["PRESENT"] },
  { key: "out", label: "Out for work", states: ["OUT"] },
  { key: "leave", label: "On leave", states: ["LEAVE"] },
  { key: "off", label: "Day off or holiday", states: ["OFF", "HOLIDAY"] },
];

async function board(db: Db, organizationId: string, userIds: string[] | undefined, now: Date) {
  const work = await getWorkingContext(db, organizationId);
  const today = now.toLocaleDateString("en-CA", { timeZone: work.calendar.timezone });
  const r = await attendanceReport(db, { organizationId, from: today, to: today, calendar: work.calendar, holidays: work.holidays, now, userIds });
  const ids = r.people.map((p) => p.userId);
  const [open, tasks, overdue] = ids.length === 0 ? [[], [], []] : await Promise.all([
    db.attendanceRecord.findMany({ where: { userId: { in: ids }, workDate: today, clockOut: null }, select: { userId: true, breaks: { where: { endAt: null }, select: { id: true } } } }),
    db.task.groupBy({ by: ["assigneeId"], where: { assigneeId: { in: ids }, parentId: null, status: { not: "DONE" }, project: { organizationId, status: { not: "CANCELLED" } } }, _count: true }),
    db.task.groupBy({ by: ["assigneeId"], where: { assigneeId: { in: ids }, parentId: null, status: { not: "DONE" }, dueDate: { lt: new Date(`${today}T00:00:00.000Z`) }, project: { organizationId, status: { not: "CANCELLED" } } }, _count: true }),
  ]);
  const onBreak = new Set(open.filter((o) => o.breaks.length > 0).map((o) => o.userId));
  const stillIn = new Set(open.map((o) => o.userId));
  const openTasks = new Map(tasks.map((t) => [t.assigneeId!, t._count]));
  const late = new Map(overdue.map((t) => [t.assigneeId!, t._count]));
  const people = r.people.map((p) => {
    const d = p.days[0];
    return {
      id: p.userId, name: p.name, department: p.department, state: d?.state ?? "OFF", stateLabel: d ? (d.state === "UPCOMING" ? "Not in yet" : STATE_LABEL[d.state]) : "",
      clockIn: d?.clockIn ?? null, clockOut: d?.clockOut ?? null, lateMinutes: d?.lateMinutes ?? 0, note: d?.note ?? null,
      onBreak: onBreak.has(p.userId), stillIn: stillIn.has(p.userId), openTasks: openTasks.get(p.userId) ?? 0, overdueTasks: late.get(p.userId) ?? 0,
    };
  });
  return {
    today,
    counts: Object.fromEntries(GROUPS.map((g) => [g.key, people.filter((p) => g.states.includes(p.state as DayState)).length])) as Record<string, number>,
    onBreak: onBreak.size,
    groups: GROUPS.map((g) => ({ key: g.key, label: g.label, people: people.filter((p) => g.states.includes(p.state as DayState)) })).filter((g) => g.people.length > 0),
  };
}

export async function hrToday(db: Db, u: StaffCaller, now = new Date()) {
  need(u, "attendance.view_all");
  return board(db, u.organizationId, undefined, now);
}

// A manager's own direct reports: their day, their open work, and how many of their requests wait for the manager.
export async function myTeam(db: Db, u: StaffCaller, now = new Date()) {
  need(u, "leave.approve");
  const team = await db.user.findMany({ where: { organizationId: u.organizationId, managerId: u.id, active: true, userType: "EMPLOYEE" }, select: { id: true } });
  const ids = team.map((t) => t.id);
  if (ids.length === 0) return { today: null, counts: {}, onBreak: 0, groups: [], size: 0, waiting: 0 };
  const [b, leave, visits] = await Promise.all([
    board(db, u.organizationId, ids, now),
    db.leaveRequest.count({ where: { userId: { in: ids }, status: "PENDING", leaveType: { organizationId: u.organizationId } } }),
    db.siteVisitRequest.count({ where: { organizationId: u.organizationId, userId: { in: ids }, status: "PENDING" } }),
  ]);
  return { ...b, size: ids.length, waiting: leave + visits };
}

// ---------- Staff directory and a person's page ----------

export async function hrPeople(db: Db, u: StaffCaller, p: { q?: string; page?: number }) {
  need(u, "hr.view");
  const q = (p.q ?? "").trim().slice(0, 80);
  const page = Math.max(1, Math.floor(p.page ?? 1));
  const where = {
    organizationId: u.organizationId, archivedAt: null, status: "ACTIVE" as const, user: { active: true, userType: "EMPLOYEE" as const },
    ...(q ? { OR: [{ user: { name: { contains: q, mode: "insensitive" as const } } }, { designation: { contains: q, mode: "insensitive" as const } }, { employeeNo: { contains: q, mode: "insensitive" as const } }] } : {}),
  };
  const [total, rows] = await Promise.all([
    db.employeeProfile.count({ where }),
    db.employeeProfile.findMany({ where, orderBy: [{ user: { name: "asc" } }, { id: "asc" }], skip: (page - 1) * PAGE, take: PAGE, select: { employeeNo: true, designation: true, user: { select: { id: true, name: true, email: true, phone: true, department: { select: { name: true } } } } } }),
  ]);
  return {
    total, page, pageSize: PAGE,
    people: rows.map((r) => ({ id: r.user.id, name: r.user.name, employeeNo: r.employeeNo, designation: r.designation, department: r.user.department?.name ?? null, email: r.user.email, phone: r.user.phone })),
  };
}

export async function hrPerson(db: Db, u: StaffCaller, userId: string, now = new Date()) {
  need(u, "hr.view");
  const person = await db.user.findFirst({
    where: { id: userId, organizationId: u.organizationId, userType: "EMPLOYEE" },
    select: { id: true, name: true, email: true, phone: true, active: true, department: { select: { name: true } }, manager: { select: { name: true } }, employeeProfile: { select: { employeeNo: true, designation: true, joinDate: true, status: true, archivedAt: true } } },
  });
  if (!person || !person.employeeProfile) throw new MobileStaffError("Person not found.");
  const work = await getWorkingContext(db, u.organizationId);
  const today = now.toLocaleDateString("en-CA", { timeZone: work.calendar.timezone });
  const monthStart = `${today.slice(0, 7)}-01`;
  const canAttendance = u.permissions.has("attendance.view_all");
  const canItems = u.permissions.has("assets.custody");
  const [report, balances, items, stock] = await Promise.all([
    canAttendance ? attendanceReport(db, { organizationId: u.organizationId, from: monthStart, to: today, calendar: work.calendar, holidays: work.holidays, now, userIds: [person.id] }) : null,
    leaveBalances(db, u.organizationId, person.id, today.slice(0, 4)),
    canItems ? itemsHeldBy(db, u.organizationId, person.id) : [],
    canItems ? db.asset.findMany({ where: { organizationId: u.organizationId, status: "ACTIVE", assignedToId: null }, select: { id: true, number: true, name: true }, orderBy: { name: "asc" }, take: 200 }) : [],
  ]);
  const row = report?.people[0];
  const p = person.employeeProfile;
  return {
    id: person.id, name: person.name, email: person.email, phone: person.phone, department: person.department?.name ?? null, manager: person.manager?.name ?? null,
    employeeNo: p.employeeNo, designation: p.designation, joinDate: p.joinDate ? p.joinDate.toISOString().slice(0, 10) : null, active: person.active && p.status === "ACTIVE" && !p.archivedAt,
    attendance: row ? {
      from: monthStart, to: today, totals: row.totals,
      days: row.days.filter((d) => d.state !== "UPCOMING" && d.state !== "NOT_JOINED").reverse().map((d) => ({ date: d.date, state: d.state, label: STATE_LABEL[d.state], clockIn: d.clockIn, clockOut: d.clockOut, lateMinutes: d.lateMinutes, note: d.note })),
    } : null,
    leave: balances.map((b) => ({ type: b.type.name, allowance: b.allowance, approved: b.approved, pending: b.pending, remaining: b.remaining })),
    items: canItems ? {
      held: items.map((i) => ({ id: i.id, number: i.number, name: i.name, condition: i.condition, confirmed: !!i.handover?.acknowledgedAt })),
      stock, conditions: [...CONDITIONS, "LOST"].map((c) => ({ key: c, label: CONDITION_LABEL[c] })),
    } : null,
  };
}

// ---------- Company items ----------

export async function issueFromPhone(db: Db, u: StaffCaller, p: { assetId: string; userId: string }): Promise<{ audit: AuditEntry; message: string }> {
  need(u, "assets.custody");
  const { asset, assignment } = await issueItem(db, { organizationId: u.organizationId, assetId: p.assetId, userId: p.userId, actorId: u.id });
  await notify(db, assignment.userId, {
    kind: "asset.issued", title: `${asset.name} (${asset.number}) has been issued to you`,
    body: "Open My profile and confirm you received it. Tell HR straight away if anything is wrong with it.", link: "/me/profile#assets", dedupeKey: `asset-issued:${assignment.id}`,
  });
  return { audit: { action: "asset.issue", entity: "Asset", entityId: asset.id, after: { to: assignment.userId, condition: assignment.conditionOut, requestId: null } }, message: "Item issued. They have been asked to confirm receipt." };
}

export async function returnFromPhone(db: Db, u: StaffCaller, p: { assetId: string; condition: string; note?: string }): Promise<{ audit: AuditEntry; message: string }> {
  need(u, "assets.custody");
  const { asset, fromUserId } = await returnItem(db, { organizationId: u.organizationId, assetId: p.assetId, actorId: u.id, condition: p.condition, note: p.note });
  if (fromUserId && fromUserId !== u.id) {
    await notify(db, fromUserId, {
      kind: "asset.returned", title: p.condition === "LOST" ? `HR recorded ${asset.name} (${asset.number}) as not returned` : `HR took back ${asset.name} (${asset.number})`,
      body: p.condition === "LOST" ? undefined : `Condition recorded: ${CONDITION_LABEL[p.condition] ?? p.condition}.`, link: "/me/profile#assets",
    });
  }
  return { audit: { action: "asset.return", entity: "Asset", entityId: asset.id, after: { from: fromUserId, condition: p.condition } }, message: p.condition === "LOST" ? "Recorded as not returned. Write it off on the website if it is gone for good." : "Taken back into stock." };
}

// ---------- Circulars ----------

export async function hrCirculars(db: Db, u: StaffCaller) {
  need(u, "circulars.send");
  const [sent, departments] = await Promise.all([
    db.circular.findMany({ where: { organizationId: u.organizationId }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, kind: true, title: true, audienceLabel: true, audience: true, createdAt: true, _count: { select: { recipients: true } } } }),
    db.department.findMany({ where: { organizationId: u.organizationId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const read = sent.length === 0 ? [] : await db.circularRecipient.groupBy({ by: ["circularId"], where: { circularId: { in: sent.map((c) => c.id) }, ackAt: { not: null } }, _count: true });
  const readBy = new Map(read.map((r) => [r.circularId, r._count]));
  return {
    kinds: Object.entries(CIRCULAR_KINDS).map(([key, label]) => ({ key, label })), departments,
    sent: sent.map((c) => ({ id: c.id, kind: CIRCULAR_KINDS[c.kind as keyof typeof CIRCULAR_KINDS] ?? c.kind, title: c.title, to: c.audienceLabel ?? (c.audience === "ALL" ? "Everyone" : c.audience.toLowerCase()), at: c.createdAt.toISOString(), recipients: c._count.recipients, read: readBy.get(c.id) ?? 0 })),
  };
}

export async function hrCircular(db: Db, u: StaffCaller, id: string) {
  need(u, "circulars.send");
  const r = await circularReport(db, u.organizationId, id);
  if (!r) throw new MobileStaffError("Circular not found.");
  return {
    id: r.circular.id, title: r.circular.title, body: r.circular.body, at: r.circular.createdAt.toISOString(), acknowledged: r.acknowledged,
    recipients: r.recipients.map((x) => ({ name: x.name, readAt: x.ackAt ? x.ackAt.toISOString() : null })),
  };
}

// Text circulars to everyone or chosen departments. Attachments, roles and chosen people stay on the website.
export async function sendFromPhone(db: Db, u: StaffCaller, p: { kind: string; title: string; body: string; departmentIds?: string[] }): Promise<{ audit: AuditEntry; message: string; id: string }> {
  need(u, "circulars.send");
  const audience: CircularAudience = p.departmentIds && p.departmentIds.length > 0 ? { type: "DEPARTMENTS", departmentIds: p.departmentIds.slice(0, 50) } : { type: "ALL" };
  const r = await sendCircular(db, { organizationId: u.organizationId, sentById: u.id, kind: p.kind, title: p.title, body: p.body, audience });
  return {
    id: r.id,
    audit: { action: "circular.send", entity: "Circular", entityId: r.id, after: { audience: audience.type, recipients: r.recipients, attachments: 0, title: p.title.slice(0, 120) } },
    message: `Sent to ${r.recipients} ${r.recipients === 1 ? "person" : "people"}. They get a notification and a popup until they confirm.`,
  };
}
