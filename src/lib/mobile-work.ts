// The Projects, Support and Content sections of the mobile app (0.6.0). A thin layer over the services the website uses
// (task-bulk, client-requests via mobile-staff, support, content), shaped as plain JSON for the phone. Each function checks the
// permission the matching web page or action checks and scopes every query to the caller's organisation and records.
// Audit entries are written by the routes from the `audit` value each write returns. Never returned: member hourly costs,
// budgets, invoices or anything financial.
import type { Prisma, PrismaClient } from "@prisma/client";
import { canSeeContentId, contentWhere } from "./content-scope";
import { CONTENT_STATUSES, PLATFORM_META, POST_TYPE_LABEL, canTransition, needsComment } from "./content-rules";
import { ContentError, transition } from "./content";
import { taskAssigned } from "./events";
import { SUPPORT_STATUSES, SupportError, setSupportStatus, staffReply } from "./support";
import { bulkEditTasks } from "./task-bulk";
import { TaskError } from "./tasks";
import { MobileStaffError, type AuditEntry, type StaffCaller } from "./mobile-staff";
import { projectColor } from "./project-color";

type Db = PrismaClient;
const need = (u: StaffCaller, p: string) => { if (!u.permissions.has(p)) throw new MobileStaffError("You do not have access to this."); };
export const workMessage = (e: unknown): string | null =>
  e instanceof MobileStaffError || e instanceof TaskError || e instanceof SupportError || e instanceof ContentError ? e.message : null;

// ---------- Projects ----------

// The same rule as projectScope on the website: everything with projects.view_all, else the projects I manage or work on.
export const phoneProjectScope = (u: StaffCaller): Prisma.ProjectWhereInput =>
  u.permissions.has("projects.view_all") ? { organizationId: u.organizationId } : { organizationId: u.organizationId, OR: [{ managerId: u.id }, { members: { some: { userId: u.id } } }] };
const OPEN_PROJECT = ["ACTIVE", "ON_HOLD"];
const startOfToday = (today: string) => new Date(`${today}T00:00:00.000Z`);

// My open projects with progress and what is waiting: overdue tasks, client requests and deliverables with the client.
export async function projectsOverview(db: Db, u: StaffCaller, today: string) {
  need(u, "projects.view");
  const projects = await db.project.findMany({
    where: { ...phoneProjectScope(u), status: { in: OPEN_PROJECT }, archivedAt: null }, orderBy: [{ deadline: { sort: "asc", nulls: "last" } }, { name: "asc" }], take: 60,
    select: { id: true, number: true, name: true, status: true, deadline: true, managerId: true, clientId: true, color: true },
  });
  const ids = projects.map((p) => p.id);
  if (!ids.length) return { projects: [], totals: { overdue: 0, requests: 0, deliverables: 0 } };
  const top = { projectId: { in: ids }, parentId: null };
  const [all, done, overdue, requests, deliverables, clients] = await Promise.all([
    db.task.groupBy({ by: ["projectId"], where: top, _count: true }),
    db.task.groupBy({ by: ["projectId"], where: { ...top, status: "DONE" }, _count: true }),
    db.task.groupBy({ by: ["projectId"], where: { ...top, status: { not: "DONE" }, dueDate: { lt: startOfToday(today) } }, _count: true }),
    db.clientRequest.groupBy({ by: ["projectId"], where: { organizationId: u.organizationId, projectId: { in: ids }, status: "PENDING" }, _count: true }),
    db.deliverable.groupBy({ by: ["projectId"], where: { organizationId: u.organizationId, projectId: { in: ids }, status: "PENDING" }, _count: true }),
    db.client.findMany({ where: { id: { in: projects.map((p) => p.clientId).filter(Boolean) as string[] } }, select: { id: true, name: true } }),
  ]);
  const count = (rows: { projectId: string; _count: number }[]) => new Map(rows.map((r) => [r.projectId, r._count]));
  const [a, d, o, r, dl] = [count(all), count(done), count(overdue), count(requests), count(deliverables)];
  const names = new Map(clients.map((c) => [c.id, c.name]));
  const rows = projects.map((p) => {
    const total = a.get(p.id) ?? 0;
    return {
      id: p.id, number: p.number, name: p.name, color: projectColor(p).hex, status: p.status, deadline: p.deadline?.toISOString().slice(0, 10) ?? null, client: p.clientId ? names.get(p.clientId) ?? null : null,
      iManage: p.managerId === u.id, tasks: total, done: d.get(p.id) ?? 0, progress: total ? Math.round(((d.get(p.id) ?? 0) / total) * 100) : 0,
      overdue: o.get(p.id) ?? 0, requests: r.get(p.id) ?? 0, deliverables: dl.get(p.id) ?? 0,
    };
  });
  // the ones needing attention first
  rows.sort((x, y) => y.overdue + y.requests - (x.overdue + x.requests));
  return { projects: rows, totals: { overdue: rows.reduce((s, x) => s + x.overdue, 0), requests: rows.reduce((s, x) => s + x.requests, 0), deliverables: rows.reduce((s, x) => s + x.deliverables, 0) } };
}

// One project: open tasks (overdue first), the team to reassign to, client requests waiting and deliverables with the client.
export async function projectDetail(db: Db, u: StaffCaller, id: string, today: string) {
  need(u, "projects.view");
  const p = await db.project.findFirst({ where: { id, ...phoneProjectScope(u) }, select: { id: true, number: true, name: true, status: true, deadline: true, managerId: true, clientId: true } });
  if (!p) return null;
  const [tasks, members, requests, deliverables, client, manager, doneCount] = await Promise.all([
    db.task.findMany({ where: { projectId: p.id, parentId: null, status: { not: "DONE" } }, orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }], take: 60, select: { id: true, title: true, status: true, priority: true, dueDate: true, assigneeId: true, blocked: true } }),
    db.projectMember.findMany({ where: { projectId: p.id }, select: { userId: true, role: true } }),
    db.clientRequest.findMany({ where: { organizationId: u.organizationId, projectId: p.id, status: "PENDING" }, orderBy: { createdAt: "asc" }, select: { id: true, title: true, details: true, wantedBy: true, createdAt: true } }),
    db.deliverable.findMany({ where: { organizationId: u.organizationId, projectId: p.id, status: { in: ["PENDING", "CHANGES_REQUESTED"] } }, orderBy: { requestedAt: "asc" }, select: { id: true, title: true, status: true, requestedAt: true, version: true } }),
    p.clientId ? db.client.findUnique({ where: { id: p.clientId }, select: { name: true } }) : null,
    db.user.findUnique({ where: { id: p.managerId }, select: { name: true } }),
    db.task.count({ where: { projectId: p.id, parentId: null, status: "DONE" } }),
  ]);
  const people = new Map((await db.user.findMany({ where: { id: { in: [...new Set([...members.map((m) => m.userId), ...tasks.map((t) => t.assigneeId).filter(Boolean) as string[]])] } }, select: { id: true, name: true, active: true } })).map((x) => [x.id, x]));
  const cut = startOfToday(today);
  const canManage = u.permissions.has("projects.manage") || p.managerId === u.id;
  return {
    project: { id: p.id, number: p.number, name: p.name, status: p.status, deadline: p.deadline?.toISOString().slice(0, 10) ?? null, client: client?.name ?? null, manager: manager?.name ?? null, done: doneCount, open: tasks.length },
    tasks: tasks.map((t) => ({ id: t.id, title: t.title, status: t.status, priority: t.priority, due: t.dueDate?.toISOString().slice(0, 10) ?? null, overdue: !!t.dueDate && t.dueDate < cut, blocked: t.blocked, assigneeId: t.assigneeId, assignee: t.assigneeId ? people.get(t.assigneeId)?.name ?? null : null })),
    team: members.filter((m) => people.get(m.userId)?.active).map((m) => ({ id: m.userId, name: people.get(m.userId)!.name, role: m.role })),
    requests: requests.map((r) => ({ id: r.id, title: r.title, details: r.details, wantedBy: r.wantedBy, at: r.createdAt })),
    deliverables: deliverables.map((x) => ({ id: x.id, title: x.title, status: x.status, version: x.version, sentAt: x.requestedAt })),
    // Reassigning follows the website's task rules (project manager or projects.manage); deciding requests needs the manager too
    canReassign: u.permissions.has("tasks.edit") && canManage, canDecideRequests: canManage,
  };
}

// Give a task to someone on the project team, through the same service as the website's task list.
export async function reassignTask(db: Db, u: StaffCaller, p: { taskId: string; userId: string | null }): Promise<{ audit: AuditEntry; message: string }> {
  need(u, "tasks.edit");
  const task = await db.task.findFirst({ where: { id: p.taskId, project: phoneProjectScope(u) }, select: { id: true, projectId: true } });
  if (!task) throw new MobileStaffError("Task not found.");
  const r = await bulkEditTasks(db, { actor: u, taskIds: [task.id], change: { kind: "assign", userId: p.userId } });
  if (r.skipped.length) throw new MobileStaffError(r.skipped[0].reason);
  if (!r.changed.length) return { audit: { action: "task.bulk_assign", entity: "Task", entityId: task.id, after: { unchanged: true } }, message: "Already with that person." };
  if (p.userId) await taskAssigned(db, { organizationId: u.organizationId, taskId: task.id, toUserId: p.userId, byUserId: u.id });
  return { audit: { action: "task.bulk_assign", entity: "Task", entityId: task.id, after: { assigneeId: p.userId } }, message: p.userId ? "Reassigned. They have been told." : "Unassigned." };
}

// ---------- Support ----------

const ACTIVE = ["OPEN", "IN_PROGRESS", "WAITING_CLIENT"];
export const SUPPORT_STATUS_LABEL: Record<string, string> = { OPEN: "Open", IN_PROGRESS: "In progress", WAITING_CLIENT: "Waiting for client", RESOLVED: "Resolved", CLOSED: "Closed" };

// Client support requests still being worked on, mine first, most recently active first.
export async function supportList(db: Db, u: StaffCaller, f: { mine?: boolean; done?: boolean }) {
  need(u, "support.view");
  const where: Prisma.SupportRequestWhereInput = { organizationId: u.organizationId, status: { in: f.done ? ["RESOLVED", "CLOSED"] : ACTIVE }, ...(f.mine ? { assigneeId: u.id } : {}) };
  const [rows, unassigned, mine] = await Promise.all([
    db.supportRequest.findMany({ where, orderBy: [{ updatedAt: "desc" }], take: 50, select: { id: true, number: true, subject: true, status: true, priority: true, clientId: true, assigneeId: true, updatedAt: true } }),
    db.supportRequest.count({ where: { organizationId: u.organizationId, assigneeId: null, status: { in: ["OPEN", "IN_PROGRESS"] } } }),
    db.supportRequest.count({ where: { organizationId: u.organizationId, assigneeId: u.id, status: { in: ACTIVE } } }),
  ]);
  const [clients, people] = await Promise.all([
    db.client.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.clientId))] } }, select: { id: true, name: true } }),
    db.user.findMany({ where: { id: { in: rows.map((r) => r.assigneeId).filter(Boolean) as string[] } }, select: { id: true, name: true } }),
  ]);
  const cn = new Map(clients.map((c) => [c.id, c.name])), pn = new Map(people.map((x) => [x.id, x.name]));
  return {
    unassigned, mine, canManage: u.permissions.has("support.manage"),
    rows: rows.map((r) => ({ id: r.id, number: r.number, subject: r.subject, status: r.status, statusLabel: SUPPORT_STATUS_LABEL[r.status] ?? r.status, priority: r.priority, client: cn.get(r.clientId) ?? null, assignee: r.assigneeId ? pn.get(r.assigneeId) ?? null : null, at: r.updatedAt })),
  };
}

// One request with its whole thread. Staff see internal notes, marked, as they do on the website.
export async function supportDetail(db: Db, u: StaffCaller, id: string) {
  need(u, "support.view");
  const r = await db.supportRequest.findFirst({ where: { id, organizationId: u.organizationId }, include: { messages: { orderBy: { createdAt: "asc" }, take: 200 } } });
  if (!r) return null;
  const [client, authors] = await Promise.all([
    db.client.findUnique({ where: { id: r.clientId }, select: { name: true } }),
    db.user.findMany({ where: { id: { in: [...new Set(r.messages.map((m) => m.authorId))] } }, select: { id: true, name: true, clientId: true } }),
  ]);
  const an = new Map(authors.map((a) => [a.id, a]));
  return {
    request: { id: r.id, number: r.number, subject: r.subject, status: r.status, statusLabel: SUPPORT_STATUS_LABEL[r.status] ?? r.status, priority: r.priority, client: client?.name ?? null, openedAt: r.createdAt },
    messages: r.messages.map((m) => ({ id: m.id, body: m.body, internal: m.internal, at: m.createdAt, by: an.get(m.authorId)?.name ?? "Former staff", fromClient: !!an.get(m.authorId)?.clientId })),
    statuses: SUPPORT_STATUSES.map((s) => ({ value: s, label: SUPPORT_STATUS_LABEL[s] })),
    canManage: u.permissions.has("support.manage"),
  };
}

export async function supportAct(db: Db, u: StaffCaller, id: string, a: { op: "reply"; body: string; internal?: boolean } | { op: "status"; status: string }): Promise<{ audit: AuditEntry; message: string }> {
  need(u, "support.manage");
  if (a.op === "reply") {
    await staffReply(db, { organizationId: u.organizationId, authorId: u.id, requestId: id, body: a.body, internal: a.internal });
    return { audit: { action: "support.reply", entity: "SupportRequest", entityId: id, after: { internal: !!a.internal } }, message: a.internal ? "Note added. The client cannot see it." : "Sent. The client has been told." };
  }
  await setSupportStatus(db, { organizationId: u.organizationId, requestId: id, status: a.status, actorId: u.id });
  return { audit: { action: "support.update", entity: "SupportRequest", entityId: id, after: { status: a.status } }, message: `Marked ${(SUPPORT_STATUS_LABEL[a.status] ?? a.status).toLowerCase()}.` };
}

// ---------- Content ----------

export const CONTENT_STATUS_LABEL: Record<string, string> = { DRAFT: "Draft", INTERNAL_REVIEW: "Internal review", CLIENT_REVIEW: "With the client", CHANGES_REQUESTED: "Changes asked", APPROVED: "Approved", SCHEDULED: "Scheduled", PUBLISHED: "Published" };
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (day: string, n: number) => isoDay(new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000));

// Posts planned for the week starting on `from` (default: today), plus anything waiting on me, within the posts I may see.
export async function contentWeek(db: Db, u: StaffCaller, today: string, from?: string) {
  need(u, "content.view");
  const start = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : today;
  const end = addDays(start, 6);
  const scope = await contentWhere(db, u);
  const select = { id: true, title: true, status: true, plannedDate: true, plannedTime: true, platforms: true, platform: true, postType: true, clientId: true, assignedToId: true } as const;
  const [week, waiting] = await Promise.all([
    db.contentItem.findMany({ where: { AND: [scope, { plannedDate: { gte: start, lte: end } }] }, orderBy: [{ plannedDate: "asc" }, { plannedTime: "asc" }], take: 150, select }),
    db.contentItem.findMany({ where: { AND: [scope, { status: { in: ["INTERNAL_REVIEW", "CHANGES_REQUESTED"] } }, { OR: [{ assignedToId: u.id }, { createdById: u.id }, ...(u.permissions.has("content.manage") ? [{ status: "INTERNAL_REVIEW" }] : [])] }] }, orderBy: { updatedAt: "desc" }, take: 30, select }),
  ]);
  const clients = new Map((await db.client.findMany({ where: { id: { in: [...new Set([...week, ...waiting].map((i) => i.clientId).filter(Boolean) as string[])] } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]));
  const shape = (i: (typeof week)[number]) => ({
    id: i.id, title: i.title, status: i.status, statusLabel: CONTENT_STATUS_LABEL[i.status] ?? i.status, date: i.plannedDate, time: i.plannedTime,
    platforms: (i.platforms.length ? i.platforms : [i.platform]).map((p) => PLATFORM_META[p]?.label ?? p), type: POST_TYPE_LABEL[i.postType] ?? i.postType,
    client: i.clientId ? clients.get(i.clientId) ?? null : "Our own", mine: i.assignedToId === u.id,
  });
  return { from: start, to: end, prev: addDays(start, -7), next: addDays(start, 7), week: week.map(shape), waiting: waiting.map(shape) };
}

// The moves this person may make from the post's status, as the website's buttons offer them.
function movesFor(u: StaffCaller, status: string, hasClient: boolean) {
  return CONTENT_STATUSES.filter((to) => to !== status && canTransition("STAFF", status, to, hasClient))
    .filter((to) => u.permissions.has(to === "SCHEDULED" || to === "PUBLISHED" ? "content.publish" : "content.manage"))
    .map((to) => ({ to, label: CONTENT_STATUS_LABEL[to], needsReason: needsComment(status, to) }));
}

export async function contentItem(db: Db, u: StaffCaller, id: string) {
  need(u, "content.view");
  if (!(await canSeeContentId(db, u, id))) return null;
  const i = await db.contentItem.findFirst({ where: { id, organizationId: u.organizationId }, select: { id: true, title: true, copy: true, hashtags: true, status: true, plannedDate: true, plannedTime: true, platforms: true, platform: true, postType: true, clientId: true, brief: true, events: { orderBy: { createdAt: "desc" }, take: 10, select: { id: true, fromStatus: true, toStatus: true, comment: true, createdAt: true, actorId: true } } } });
  if (!i) return null;
  const [client, actors] = await Promise.all([
    i.clientId ? db.client.findUnique({ where: { id: i.clientId }, select: { name: true } }) : null,
    db.user.findMany({ where: { id: { in: [...new Set(i.events.map((e) => e.actorId))] } }, select: { id: true, name: true } }),
  ]);
  const an = new Map(actors.map((a) => [a.id, a.name]));
  return {
    item: { id: i.id, title: i.title, copy: i.copy, hashtags: i.hashtags, brief: i.brief, status: i.status, statusLabel: CONTENT_STATUS_LABEL[i.status] ?? i.status, date: i.plannedDate, time: i.plannedTime, platforms: (i.platforms.length ? i.platforms : [i.platform]).map((p) => PLATFORM_META[p]?.label ?? p), type: POST_TYPE_LABEL[i.postType] ?? i.postType, client: client?.name ?? "Our own" },
    history: i.events.map((e) => ({ id: e.id, from: e.fromStatus ? CONTENT_STATUS_LABEL[e.fromStatus] ?? e.fromStatus : null, to: CONTENT_STATUS_LABEL[e.toStatus] ?? e.toStatus, comment: e.comment, at: e.createdAt, by: an.get(e.actorId) ?? null })),
    moves: movesFor(u, i.status, !!i.clientId),
  };
}

// Move a post to its next step through the content workflow (which checks the rules, the project manager and captions).
export async function moveContent(db: Db, u: StaffCaller, id: string, to: string, comment?: string): Promise<{ audit: AuditEntry; message: string }> {
  need(u, to === "SCHEDULED" || to === "PUBLISHED" ? "content.publish" : "content.manage");
  if (!(await canSeeContentId(db, u, id))) throw new MobileStaffError("Post not found.");
  await transition(db, { organizationId: u.organizationId, id, actor: { id: u.id, type: "STAFF" }, to, comment });
  return { audit: { action: `content.${to.toLowerCase()}`, entity: "ContentItem", entityId: id }, message: `Moved to ${(CONTENT_STATUS_LABEL[to] ?? to).toLowerCase()}.` };
}
