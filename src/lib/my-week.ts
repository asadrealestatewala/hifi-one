// My week (Friendliness Phase 4, Bordio-style): a person's own tasks in Monday-to-Sunday day columns, by the day they PLAN to
// work on each one (Task.plannedFor), with unplanned tasks in a side list. Planning never changes the due date or the
// assignee: the manager still owns both (Asad, 2026-12-18: keep the existing task workflow). Each day shows the hours planned
// (estimates) against the hours the person can work (working calendar, public holidays, approved leave).
// The team week gives a manager the same picture per person, read-only, so they see who is free without a report.
// Free of Next.js imports so it can be tested against the database.
import type { Prisma, PrismaClient } from "@prisma/client";
import { TaskError } from "./tasks";
import { type Calendar, isWorkingDate } from "./working-calendar";
import { addDays, weekStart } from "./workload";
import { projectColor } from "./project-color";

type Db = PrismaClient;

export const WEEK_TRAY_LIMIT = 80;
export const WEEK_TASK_LIMIT = 300;
export const TEAM_PEOPLE_LIMIT = 60;

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const round1 = (n: number) => Math.round(n * 10) / 10;
const at = (date: string) => new Date(`${date}T00:00:00.000Z`);
export const isPlanDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && ymd(at(s)) === s;
export const weekOf = (asked: string | undefined | null, today: string) => weekStart(isPlanDate(asked) ? asked : today);

export type WeekTask = {
  id: string; title: string; status: string; priority: string; hours: number | null;
  due: string | null; dueLate: boolean; // due date passed and not done
  afterDue: boolean; // planned for a day after its due date
  planned: string | null; carried: boolean; // planned for a day already gone and still open
  project: { id: string; name: string; color: string };
  href: string;
};
export type WeekDay = { date: string; working: boolean; holiday: string | null; away: boolean; today: boolean; past: boolean; capacityHours: number; plannedHours: number; unestimated: number; tasks: WeekTask[] };
export type MyWeek = { from: string; to: string; prev: string; next: string; days: WeekDay[]; tray: WeekTask[]; trayTotal: number; plannedHours: number; capacityHours: number };

const taskSelect = {
  id: true, title: true, status: true, priority: true, estimatedHours: true, dueDate: true, plannedFor: true, planOrder: true, projectId: true,
  project: { select: { id: true, name: true, color: true } },
} as const;
type Row = Prisma.TaskGetPayload<{ select: typeof taskSelect }>;

const openProject: Prisma.ProjectWhereInput = { status: { in: ["ACTIVE", "ON_HOLD"] }, archivedAt: null };

function toTask(t: Row, today: string): WeekTask {
  const due = t.dueDate ? ymd(t.dueDate) : null;
  const planned = t.plannedFor ? ymd(t.plannedFor) : null;
  const open = t.status !== "DONE";
  return {
    id: t.id, title: t.title, status: t.status, priority: t.priority, hours: t.estimatedHours === null ? null : Number(t.estimatedHours),
    due, dueLate: open && Boolean(due && due < today), afterDue: open && Boolean(due && planned && planned > due),
    planned, carried: open && Boolean(planned && planned < today),
    project: { id: t.project.id, name: t.project.name, color: projectColor(t.project).hex },
    href: `/projects/${t.projectId}?task=${t.id}`,
  };
}

async function leaveDays(db: Db, userIds: string[], from: string, to: string) {
  const rows = await db.leaveRequest.findMany({ where: { userId: { in: userIds }, status: "APPROVED", startDate: { lte: to }, endDate: { gte: from } }, select: { userId: true, startDate: true, endDate: true } });
  return (uid: string, d: string) => rows.some((l) => l.userId === uid && l.startDate <= d && d <= l.endDate);
}

const dayCapacity = (cal: Calendar, date: string, holidays: readonly string[], away: boolean) =>
  away || !isWorkingDate(cal, date, holidays) ? 0 : round1(cal.fullDayMinutes / 60);

export async function loadMyWeek(db: Db, p: {
  organizationId: string; userId: string; today: string; week: string; calendar: Calendar; holidays: { date: string; name: string }[];
}): Promise<MyWeek> {
  const from = weekStart(p.week);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const to = dates[6];
  const mine: Prisma.TaskWhereInput = { assigneeId: p.userId, project: { organizationId: p.organizationId, ...openProject } };
  // the tray: open tasks with no plan, or planned for a day already gone (carried over); nearest due date first
  const trayWhere: Prisma.TaskWhereInput = { ...mine, status: { not: "DONE" }, OR: [{ plannedFor: null }, { plannedFor: { lt: at(p.today < from ? p.today : from) } }] };
  const [inWeek, tray, trayTotal, away] = await Promise.all([
    db.task.findMany({
      where: { ...mine, plannedFor: { gte: at(from), lt: at(addDays(to, 1)) } },
      select: taskSelect, orderBy: [{ plannedFor: "asc" }, { planOrder: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }], take: WEEK_TASK_LIMIT,
    }),
    db.task.findMany({ where: trayWhere, select: taskSelect, orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }], take: WEEK_TRAY_LIMIT }),
    db.task.count({ where: trayWhere }),
    leaveDays(db, [p.userId], from, to),
  ]);
  const holidayDates = p.holidays.map((h) => h.date);
  const holidayName = new Map(p.holidays.map((h) => [h.date, h.name]));
  const days = dates.map((date): WeekDay => {
    const tasks = inWeek.filter((t) => ymd(t.plannedFor!) === date).map((t) => toTask(t, p.today));
    const isAway = away(p.userId, date);
    const open = tasks.filter((t) => t.status !== "DONE");
    return {
      date, working: isWorkingDate(p.calendar, date, holidayDates), holiday: holidayName.get(date) ?? null, away: isAway, today: date === p.today, past: date < p.today,
      capacityHours: dayCapacity(p.calendar, date, holidayDates, isAway),
      plannedHours: round1(tasks.reduce((n, t) => n + (t.hours ?? 0), 0)), unestimated: open.filter((t) => t.hours === null).length, tasks,
    };
  });
  return {
    from, to, prev: addDays(from, -7), next: addDays(from, 7), days,
    tray: tray.map((t) => toTask(t, p.today)), trayTotal,
    plannedHours: round1(days.reduce((n, d) => n + d.plannedHours, 0)), capacityHours: round1(days.reduce((n, d) => n + d.capacityHours, 0)),
  };
}

export type PlanResult = { task: { id: string; title: string; projectId: string }; before: string | null; after: string | null; changed: boolean };

// Puts one of the person's own tasks on a day (or back in the side list with date null), at a position in that day.
// Rules: the task is assigned to the person, it is not done, its project is open, and the day is a real date.
// The rest of that day is renumbered so the order the person dragged is the order everyone sees.
export async function planMyTask(db: Db, p: { actor: { id: string; organizationId: string }; taskId: string; date: string | null; index?: number }): Promise<PlanResult> {
  if (p.date !== null && !isPlanDate(p.date)) throw new TaskError("Choose a valid day.");
  const t = await db.task.findFirst({
    where: { id: p.taskId, project: { organizationId: p.actor.organizationId } },
    select: { id: true, title: true, projectId: true, assigneeId: true, status: true, plannedFor: true, project: { select: { status: true, archivedAt: true } } },
  });
  if (!t) throw new TaskError("Task not found.");
  if (t.assigneeId !== p.actor.id) throw new TaskError("You can only plan tasks assigned to you.");
  if (t.project.status === "COMPLETED" || t.project.status === "CANCELLED" || t.project.archivedAt) throw new TaskError("The project is closed.");
  if (t.status === "DONE") throw new TaskError("This task is done.");
  const before = t.plannedFor ? ymd(t.plannedFor) : null;
  if (p.date === null) {
    if (before !== null) await db.task.update({ where: { id: t.id }, data: { plannedFor: null, planOrder: null } });
    return { task: { id: t.id, title: t.title, projectId: t.projectId }, before, after: null, changed: before !== null };
  }
  const date = p.date;
  await db.$transaction(async (tx) => {
    const sameDay = await tx.task.findMany({
      where: { assigneeId: p.actor.id, plannedFor: at(date), NOT: { id: t.id } },
      select: { id: true }, orderBy: [{ planOrder: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    });
    const ids = sameDay.map((x) => x.id);
    const index = Math.max(0, Math.min(ids.length, Math.floor(p.index ?? ids.length)));
    ids.splice(index, 0, t.id);
    for (let i = 0; i < ids.length; i++) {
      await tx.task.update({ where: { id: ids[i] }, data: ids[i] === t.id ? { plannedFor: at(date), planOrder: i } : { planOrder: i } });
    }
  });
  return { task: { id: t.id, title: t.title, projectId: t.projectId }, before, after: date, changed: true };
}

export type TeamDay = { date: string; capacityHours: number; plannedHours: number; tasks: number; unestimated: number; away: boolean };
export type TeamPerson = { userId: string; name: string; days: TeamDay[]; plannedHours: number; capacityHours: number };
export type TeamWeek = { from: string; to: string; prev: string; next: string; days: { date: string; working: boolean; holiday: string | null; today: boolean }[]; people: TeamPerson[] };

// Who may see the team week: projects.manage sees everyone on an open project; a project manager sees the teams of the
// projects they run. Everyone else gets null (and the page shows only their own week).
export async function teamScope(db: Db, actor: { id: string; organizationId: string; permissions: ReadonlySet<string> }): Promise<Prisma.ProjectWhereInput | null> {
  const base: Prisma.ProjectWhereInput = { organizationId: actor.organizationId, ...openProject };
  if (actor.permissions.has("projects.manage")) return base;
  const runs = await db.project.count({ where: { ...base, managerId: actor.id } });
  return runs > 0 ? { ...base, managerId: actor.id } : null;
}

// Read-only. A task counts on the day it is planned, or on its due day when the person has not planned it yet.
export async function loadTeamWeek(db: Db, p: {
  scope: Prisma.ProjectWhereInput; organizationId: string; today: string; week: string; calendar: Calendar; holidays: { date: string; name: string }[];
}): Promise<TeamWeek> {
  const from = weekStart(p.week);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const to = dates[6];
  const members = await db.projectMember.findMany({ where: { project: p.scope }, select: { userId: true }, distinct: ["userId"] });
  const users = await db.user.findMany({
    where: { id: { in: members.map((m) => m.userId) }, organizationId: p.organizationId, active: true, userType: "EMPLOYEE" },
    select: { id: true, name: true }, orderBy: { name: "asc" }, take: TEAM_PEOPLE_LIMIT,
  });
  const ids = users.map((u) => u.id);
  const range = { gte: at(from), lt: at(addDays(to, 1)) };
  const [tasks, away] = await Promise.all([
    db.task.findMany({
      where: { assigneeId: { in: ids }, status: { not: "DONE" }, project: p.scope, OR: [{ plannedFor: range }, { plannedFor: null, dueDate: range }] },
      select: { assigneeId: true, plannedFor: true, dueDate: true, estimatedHours: true }, take: 2000,
    }),
    leaveDays(db, ids, from, to),
  ]);
  const holidayDates = p.holidays.map((h) => h.date);
  const people = users.map((u): TeamPerson => {
    const own = tasks.filter((t) => t.assigneeId === u.id);
    const days = dates.map((date): TeamDay => {
      const on = own.filter((t) => ymd((t.plannedFor ?? t.dueDate)!) === date);
      const isAway = away(u.id, date);
      return {
        date, away: isAway, capacityHours: dayCapacity(p.calendar, date, holidayDates, isAway), tasks: on.length,
        plannedHours: round1(on.reduce((n, t) => n + (t.estimatedHours === null ? 0 : Number(t.estimatedHours)), 0)), unestimated: on.filter((t) => t.estimatedHours === null).length,
      };
    });
    return { userId: u.id, name: u.name, days, plannedHours: round1(days.reduce((n, d) => n + d.plannedHours, 0)), capacityHours: round1(days.reduce((n, d) => n + d.capacityHours, 0)) };
  });
  const holidayName = new Map(p.holidays.map((h) => [h.date, h.name]));
  return { from, to, prev: addDays(from, -7), next: addDays(from, 7), days: dates.map((date) => ({ date, working: isWorkingDate(p.calendar, date, holidayDates), holiday: holidayName.get(date) ?? null, today: date === p.today })), people };
}

// The load of one day in words and a tone, shared by the web and the app.
export function loadTone(planned: number, capacity: number): "free" | "ok" | "full" | "over" | "off" {
  if (capacity <= 0) return planned > 0 ? "over" : "off";
  const r = planned / capacity;
  return r > 1 ? "over" : r >= 0.85 ? "full" : r >= 0.25 ? "ok" : "free";
}

// Delivery staff (designers, editors, ads experts) land on My week; anyone who works with sales, HR, money or the whole
// business lands on the dashboard, where My day sits (Asad, 2026-12-18).
export function landsOnMyWeek(permissions: ReadonlySet<string>): boolean {
  if (!permissions.has("projects.view")) return false;
  return !["crm.view", "hr.view", "finance.view", "dashboard.executive", "attendance.view_all"].some((x) => permissions.has(x));
}
