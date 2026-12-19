// Subtasks, checklists (rules in task-checklists.ts), dependencies, recurrence and comments on project tasks. Callers have already checked that the person may touch the project.
import type { Prisma, PrismaClient, Task } from "@prisma/client";
import { milestoneAfterTaskMove, type MilestoneAutomation } from "./project-automations";
import { RECURRENCES, nextDue, openBlockers, wouldCycle, type Recurrence } from "./task-rules";
import { recordReviewMove, type ReviewOutcome } from "./task-review-record";

export class TaskError extends Error {}
type Db = PrismaClient;
type Tx = Prisma.TransactionClient;

async function load(db: Db | Tx, projectId: string, id: string) {
  const t = await db.task.findFirst({ where: { id, projectId } });
  if (!t) throw new TaskError("Task not found.");
  return t;
}

export async function addSubtask(db: Db, p: { projectId: string; parentId: string; title: string; assigneeId?: string | null; actorId: string }) {
  const parent = await load(db, p.projectId, p.parentId);
  if (parent.parentId) throw new TaskError("Subtasks cannot have their own subtasks.");
  if (parent.status === "DONE") throw new TaskError("Reopen the task before adding subtasks to it.");
  const title = p.title.trim().slice(0, 200);
  if (title.length < 2) throw new TaskError("Give the subtask a title.");
  if (p.assigneeId && !(await db.projectMember.findUnique({ where: { projectId_userId: { projectId: p.projectId, userId: p.assigneeId } } }))) throw new TaskError("Assign subtasks to project members.");
  return db.task.create({ data: { projectId: p.projectId, parentId: parent.id, title, assigneeId: p.assigneeId ?? null, createdById: p.actorId, priority: parent.priority, dueDate: parent.dueDate, dueTime: parent.dueTime, assignedAt: p.assigneeId ? new Date() : null } });
}

export async function setBlockers(db: Db, p: { projectId: string; taskId: string; blockerIds: string[] }) {
  const task = await load(db, p.projectId, p.taskId);
  const ids = [...new Set(p.blockerIds)];
  if (ids.length > 10) throw new TaskError("A task can wait for at most 10 others.");
  if (ids.includes(task.id)) throw new TaskError("A task cannot wait for itself.");
  const all = await db.task.findMany({ where: { projectId: p.projectId }, select: { id: true, blockedBy: true, parentId: true } });
  const known = new Map(all.map((t) => [t.id, t]));
  if (ids.some((i) => !known.has(i))) throw new TaskError("Choose tasks from this project.");
  if (ids.some((i) => known.get(i)!.parentId === task.id || task.parentId === i)) throw new TaskError("A task and its own subtasks are already linked, so they cannot block each other.");
  if (wouldCycle(all, task.id, ids)) throw new TaskError("That would make tasks wait for each other in a loop.");
  return db.task.update({ where: { id: task.id }, data: { blockedBy: ids } });
}

export async function setRecurrence(db: Db, p: { projectId: string; taskId: string; recurrence: string | null }) {
  const task = await load(db, p.projectId, p.taskId);
  if (p.recurrence && !(RECURRENCES as readonly string[]).includes(p.recurrence)) throw new TaskError("Choose daily, weekly or monthly.");
  if (task.parentId && p.recurrence) throw new TaskError("Only top-level tasks can repeat.");
  return db.task.update({ where: { id: task.id }, data: { recurrence: p.recurrence } });
}

// Status change with the dependency rules. Returns the next occurrence when a recurring task was just completed, and what the
// milestone automation did (milestone completed with its draft invoice, or reopened) so callers can audit it.
// `review` is set by the approval actions (Approve, Revision needed); `actorIsManager` defaults to "is the project's manager".
type StatusMove = { projectId: string; taskId: string; status: string; actorId: string; now?: Date; review?: { outcome: ReviewOutcome; comment: string | null }; actorIsManager?: boolean };
export async function changeTaskStatus(db: Db, p: StatusMove): Promise<{ task: Task; next: Task | null; milestone: MilestoneAutomation | null }> {
  const r = await moveInTransaction(db, p);
  const milestone = r.changed ? await milestoneAfterTaskMove(db, { taskId: p.taskId, status: p.status, actorId: p.actorId }) : null;
  return { task: r.task, next: r.next, milestone };
}

function moveInTransaction(db: Db, p: StatusMove) {
  return db.$transaction(async (tx) => {
    const task = await load(tx, p.projectId, p.taskId);
    if (task.status === p.status) return { task, next: null, changed: false };
    if (p.status !== "TODO") {
      const blockers = task.blockedBy.length ? await tx.task.findMany({ where: { id: { in: task.blockedBy } }, select: { id: true, title: true, status: true } }) : [];
      const open = openBlockers(task.blockedBy, new Map(blockers.map((b) => [b.id, b])));
      if (open.length) throw new TaskError(`Waiting for: ${open.map((b) => b.title).join(", ")}.`);
    }
    if (p.status === "DONE") {
      const subs = await tx.task.count({ where: { parentId: task.id, status: { not: "DONE" } } });
      if (subs) throw new TaskError(`${subs} subtask${subs === 1 ? " is" : "s are"} not done yet.`);
      const unticked = await tx.taskChecklistItem.count({ where: { taskId: task.id, done: false } });
      if (unticked) throw new TaskError(`${unticked} checklist item${unticked === 1 ? " is" : "s are"} not ticked yet.`);
    }
    const now = p.now ?? new Date();
    const isManager = p.actorIsManager ?? (await tx.project.findUnique({ where: { id: task.projectId }, select: { managerId: true } }))?.managerId === p.actorId;
    await recordReviewMove(tx, { taskId: task.id, from: task.status, to: p.status, actorId: p.actorId, isManager, now, outcome: p.review?.outcome, comment: p.review?.comment });
    const updated = await tx.task.update({ where: { id: task.id }, data: { status: p.status, completedAt: p.status === "DONE" ? (p.now ?? new Date()) : null, ...(p.status === "IN_PROGRESS" && !task.startedAt ? { startedAt: p.now ?? new Date() } : {}) } });
    let next: Task | null = null;
    if (p.status === "DONE" && task.recurrence) {
      // The unique recurredFromId makes this safe if two people complete the task at the same moment
      const exists = await tx.task.findUnique({ where: { recurredFromId: task.id } });
      if (!exists) {
        next = await tx.task.create({
          data: {
            projectId: task.projectId, title: task.title, description: task.description, priority: task.priority, assigneeId: task.assigneeId, clientVisible: task.clientVisible, milestoneId: task.milestoneId,
            estimatedHours: task.estimatedHours, recurrence: task.recurrence, recurredFromId: task.id, createdById: p.actorId, dueDate: nextDue(task.dueDate, task.recurrence as Recurrence, p.now), dueTime: task.dueTime, assignedAt: task.assigneeId ? (p.now ?? new Date()) : null,
            labelIds: task.labelIds,
          },
        });
        // The next occurrence starts with the same checklist, all unticked
        const items = await tx.taskChecklistItem.findMany({ where: { taskId: task.id }, orderBy: { sortOrder: "asc" }, select: { text: true, sortOrder: true } });
        if (items.length) await tx.taskChecklistItem.createMany({ data: items.map((i) => ({ taskId: next!.id, text: i.text, sortOrder: i.sortOrder })) });
      }
    }
    return { task: updated, next, changed: true };
  });
}

export async function addComment(db: Db, p: { projectId: string; taskId: string; authorId: string; body: string; internal?: boolean }) {
  await load(db, p.projectId, p.taskId);
  const body = p.body.trim();
  if (!body) throw new TaskError("Write a comment first.");
  if (body.length > 4000) throw new TaskError("The comment is too long.");
  return db.taskComment.create({ data: { taskId: p.taskId, authorId: p.authorId, body, internal: p.internal ?? true } });
}

// "Hand to": a project manager passes an open task to a team member (designer, editor, ads expert). Only the assignee and
// the hand-over time change; the caller has checked that the person may manage the project, audits and notifies.
export async function handTask(db: Db, p: { projectId: string; taskId: string; toUserId: string; now?: Date }): Promise<{ task: Task; fromUserId: string | null }> {
  const task = await load(db, p.projectId, p.taskId);
  if (task.status === "DONE") throw new TaskError("This task is done. Reopen it before handing it on.");
  if (task.assigneeId === p.toUserId) throw new TaskError("The task is already with that person.");
  const member = await db.projectMember.findUnique({ where: { projectId_userId: { projectId: p.projectId, userId: p.toUserId } } });
  if (!member) throw new TaskError("Hand tasks only to people on this project's team.");
  const updated = await db.task.update({ where: { id: task.id }, data: { assigneeId: p.toUserId, assignedAt: p.now ?? new Date() } });
  return { task: updated, fromUserId: task.assigneeId };
}

// Quick add at the foot of a board column: a title alone, into To do or In progress. Details (assignee, due date) follow
// with "Hand to" or the task panel. The caller has checked project management rights, audits and revalidates.
export const QUICK_ADD_STATUSES = ["TODO", "IN_PROGRESS"] as const;
export async function quickAddTask(db: Db, p: { projectId: string; title: string; status: string; actorId: string }): Promise<Task> {
  const title = p.title.trim().replace(/\s+/g, " ").slice(0, 200);
  if (title.length < 2) throw new TaskError("Give the task a title of at least 2 characters.");
  if (!(QUICK_ADD_STATUSES as readonly string[]).includes(p.status)) throw new TaskError("Add new tasks to To do or In progress.");
  return db.task.create({ data: { projectId: p.projectId, title, status: p.status, createdById: p.actorId, startedAt: p.status === "IN_PROGRESS" ? new Date() : null } });
}

// Order inside one board column (Friendliness Phase 4). `ids` is the column as the manager left it; every id must be a task
// of this project in that status, and every task of the column must be named once, so a stale screen cannot scramble it.
// The caller has checked project management rights, audits and revalidates.
export async function reorderColumn(db: Db, p: { projectId: string; status: string; ids: string[] }): Promise<number> {
  if (!Array.isArray(p.ids) || p.ids.length === 0 || p.ids.length > 500 || new Set(p.ids).size !== p.ids.length) throw new TaskError("Nothing to reorder.");
  const column = await db.task.findMany({ where: { projectId: p.projectId, status: p.status, parentId: null }, select: { id: true } });
  const known = new Set(column.map((t) => t.id));
  if (column.length !== p.ids.length || !p.ids.every((id) => known.has(id))) throw new TaskError("The board changed. Refresh and try again.");
  await db.$transaction(p.ids.map((id, i) => db.task.update({ where: { id }, data: { sortOrder: i } })));
  return p.ids.length;
}
