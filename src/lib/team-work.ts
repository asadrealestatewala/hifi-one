// "Waiting on my team": open tasks a manager has passed to other people. A task counts when it is in a project the person
// manages, or the person created it, and it is now assigned to someone else. The longest-held task comes first, so a
// project manager (or the CMO or COO who assigned the work) sees what to chase. Free of Next.js imports so it can be tested.
import type { PrismaClient, Prisma } from "@prisma/client";

type Db = PrismaClient;

export type TeamWorkRow = {
  id: string; title: string; status: string; priority: string; dueDate: Date | null;
  heldSince: Date; // when the current assignee got it
  assignee: { id: string; name: string };
  project: { id: string; name: string; color?: string | null };
};

export function teamWorkWhere(p: { organizationId: string; userId: string }): Prisma.TaskWhereInput {
  return {
    status: { not: "DONE" },
    assigneeId: { not: null },
    NOT: { assigneeId: p.userId },
    project: { organizationId: p.organizationId, status: { in: ["ACTIVE", "ON_HOLD"] }, archivedAt: null },
    OR: [{ project: { managerId: p.userId } }, { createdById: p.userId }],
  };
}

export async function loadTeamWork(db: Db, p: { organizationId: string; userId: string; skip?: number; take?: number }): Promise<{ count: number; rows: TeamWorkRow[] }> {
  const where = teamWorkWhere(p);
  const [count, tasks] = await Promise.all([
    db.task.count({ where }),
    db.task.findMany({
      where,
      orderBy: [{ assignedAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }, { id: "asc" }],
      skip: p.skip ?? 0, take: p.take ?? 25,
      select: { id: true, title: true, status: true, priority: true, dueDate: true, assignedAt: true, createdAt: true, assigneeId: true, project: { select: { id: true, name: true, color: true } } },
    }),
  ]);
  const ids = [...new Set(tasks.map((t) => t.assigneeId!))];
  const users = ids.length ? await db.user.findMany({ where: { id: { in: ids }, organizationId: p.organizationId }, select: { id: true, name: true } }) : [];
  const nameOf = new Map(users.map((u) => [u.id, u.name]));
  return {
    count,
    rows: tasks.map((t) => ({
      id: t.id, title: t.title, status: t.status, priority: t.priority, dueDate: t.dueDate,
      heldSince: t.assignedAt ?? t.createdAt,
      assignee: { id: t.assigneeId!, name: nameOf.get(t.assigneeId!) ?? "Unknown" },
      project: t.project,
    })),
  };
}

// "3 days", "5 hours", "under an hour": how long the assignee has held the task.
export function heldFor(since: Date, now: Date): string {
  const mins = Math.max(0, Math.floor((now.getTime() - since.getTime()) / 60_000));
  if (mins < 60) return "under an hour";
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"}`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"}`;
}
