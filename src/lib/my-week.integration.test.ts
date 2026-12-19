// My week against hifi_one_test: day columns by planned day, the side list, capacity, planning rules and the team week.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { landsOnMyWeek, loadMyWeek, loadTeamWeek, loadTone, planMyTask, teamScope, weekOf } from "./my-week";
import { calendarFrom } from "./working-calendar";
import { reorderColumn } from "./tasks";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://hifi:hifi_local_dev@localhost:54329/hifi_one_test";
const db = new PrismaClient({ datasourceUrl: url });
const TODAY = "2026-11-18"; // a Wednesday; the week runs 16 to 22 November
const CAL = calendarFrom({ workStart: "09:00", workEnd: "18:30", lunchMinutes: 30, graceMinutes: 10, workDays: "1,2,3,4,5" }, "Asia/Karachi"); // 9 h days
const d = (s: string) => new Date(`${s}T00:00:00Z`);
const HOLIDAYS = [{ date: "2026-11-17", name: "Test holiday" }];

let org: string, otherOrg: string, boss: string, ana: string, bob: string, outsider: string;
let proj: string, closed: string;
let tB: string, tC: string, tNoPlan: string, tCarried: string, tDone: string, tBob: string, tClosed: string, tForeign: string;

beforeAll(async () => {
  await db.$executeRawUnsafe('TRUNCATE "LeaveRequest","LeaveType","TimeEntry","Task","ProjectMember","Project","User","Organization" CASCADE');
  org = (await db.organization.create({ data: { name: "Week Org" } })).id;
  otherOrg = (await db.organization.create({ data: { name: "Other Org" } })).id;
  const mk = (name: string, o = org) => db.user.create({ data: { organizationId: o, name, email: `${name}@week.test`, passwordHash: "x", userType: "EMPLOYEE" } }).then((u) => u.id);
  boss = await mk("boss"); ana = await mk("ana"); bob = await mk("bob"); outsider = await mk("outsider", otherOrg);
  proj = (await db.project.create({ data: { organizationId: org, number: "P-1", name: "Launch", managerId: boss, members: { create: [{ userId: boss }, { userId: ana }, { userId: bob }] } } })).id;
  closed = (await db.project.create({ data: { organizationId: org, number: "P-2", name: "Old", managerId: boss, status: "COMPLETED", members: { create: [{ userId: ana }] } } })).id;
  const foreign = (await db.project.create({ data: { organizationId: otherOrg, number: "P-9", name: "Elsewhere", managerId: outsider, members: { create: [{ userId: outsider }] } } })).id;
  const t = (projectId: string, title: string, over: Record<string, unknown> = {}) => db.task.create({ data: { projectId, title, ...over } }).then((x) => x.id);
  await t(proj, "carousel", { assigneeId: ana, plannedFor: d("2026-11-19"), planOrder: 0, estimatedHours: "4", dueDate: d("2026-11-17") });
  tB = await t(proj, "reel", { assigneeId: ana, plannedFor: d("2026-11-19"), planOrder: 1, estimatedHours: "6" });
  tC = await t(proj, "ads", { assigneeId: ana, plannedFor: d("2026-11-20") });
  tNoPlan = await t(proj, "no plan", { assigneeId: ana, dueDate: d("2026-11-21"), estimatedHours: "2" });
  tCarried = await t(proj, "carried", { assigneeId: ana, plannedFor: d("2026-11-10") });
  tDone = await t(proj, "done", { assigneeId: ana, status: "DONE", plannedFor: d("2026-11-16"), estimatedHours: "1" });
  tBob = await t(proj, "bob's", { assigneeId: bob, dueDate: d("2026-11-20"), estimatedHours: "8" });
  tClosed = await t(closed, "closed", { assigneeId: ana });
  tForeign = await t(foreign, "foreign", { assigneeId: outsider });
  const lt = await db.leaveType.create({ data: { organizationId: org, name: "Annual", daysPerYear: "14" } });
  await db.leaveRequest.create({ data: { userId: ana, leaveTypeId: lt.id, startDate: "2026-11-21", endDate: "2026-11-21", days: "1", status: "APPROVED" } });
});
afterAll(async () => { await db.$disconnect(); });

const mine = (userId = ana, week = TODAY) => loadMyWeek(db, { organizationId: org, userId, today: TODAY, week, calendar: CAL, holidays: HOLIDAYS });

describe("weekOf", () => {
  it("snaps to Monday and ignores nonsense", () => {
    expect(weekOf("2026-11-22", TODAY)).toBe("2026-11-16");
    expect(weekOf("2026-02-31", TODAY)).toBe("2026-11-16");
    expect(weekOf(undefined, TODAY)).toBe("2026-11-16");
  });
});

describe("loadMyWeek", () => {
  it("puts tasks on the day they are planned, in the person's order, with hours against capacity", async () => {
    const w = await mine();
    const thu = w.days.find((x) => x.date === "2026-11-19")!;
    expect(thu.tasks.map((t) => t.title)).toEqual(["carousel", "reel"]);
    expect(thu.plannedHours).toBe(10);
    expect(thu.capacityHours).toBe(9);
    expect(thu.tasks[0].dueLate).toBe(true);
    expect(thu.tasks[0].afterDue).toBe(true);
    expect(w.days.find((x) => x.date === "2026-11-20")!.unestimated).toBe(1);
  });
  it("gives no hours on a holiday, a weekend or a day on leave, and keeps done tasks on their day", async () => {
    const w = await mine();
    expect(w.days.find((x) => x.date === "2026-11-17")!.capacityHours).toBe(0);
    const sat = w.days.find((x) => x.date === "2026-11-21")!;
    expect(sat.away).toBe(true);
    expect(sat.capacityHours).toBe(0);
    expect(w.days.find((x) => x.date === "2026-11-16")!.tasks.map((t) => t.title)).toEqual(["done"]);
  });
  it("lists unplanned and carried-over tasks in the side list, never closed projects or other people's work", async () => {
    const w = await mine();
    expect(w.tray.map((t) => t.title).sort()).toEqual(["carried", "no plan"]);
    expect(w.tray.find((t) => t.title === "carried")!.carried).toBe(true);
    expect(w.trayTotal).toBe(2);
  });
});

describe("planMyTask", () => {
  const ac = (id = ana, organizationId = org) => ({ id, organizationId });
  it("plans a task at a position and renumbers the day", async () => {
    const r = await planMyTask(db, { actor: ac(), taskId: tNoPlan, date: "2026-11-19", index: 1 });
    expect(r).toMatchObject({ before: null, after: "2026-11-19", changed: true });
    const thu = (await mine()).days.find((x) => x.date === "2026-11-19")!;
    expect(thu.tasks.map((t) => t.title)).toEqual(["carousel", "no plan", "reel"]);
    // the due date and assignee are untouched
    const row = await db.task.findUniqueOrThrow({ where: { id: tNoPlan } });
    expect(row.dueDate?.toISOString().slice(0, 10)).toBe("2026-11-21");
    expect(row.assigneeId).toBe(ana);
  });
  it("moves within a day and back to the side list", async () => {
    await planMyTask(db, { actor: ac(), taskId: tB, date: "2026-11-19", index: 0 });
    expect((await mine()).days.find((x) => x.date === "2026-11-19")!.tasks.map((t) => t.title)).toEqual(["reel", "carousel", "no plan"]);
    const r = await planMyTask(db, { actor: ac(), taskId: tNoPlan, date: null });
    expect(r).toMatchObject({ before: "2026-11-19", after: null, changed: true });
    expect((await mine()).tray.map((t) => t.title)).toContain("no plan");
  });
  it("refuses someone else's task, even for the project manager", async () => {
    await expect(planMyTask(db, { actor: ac(boss), taskId: tC, date: "2026-11-19" })).rejects.toThrow("assigned to you");
    await expect(planMyTask(db, { actor: ac(ana), taskId: tBob, date: "2026-11-19" })).rejects.toThrow("assigned to you");
  });
  it("refuses another organization's task, done tasks, closed projects and bad dates", async () => {
    await expect(planMyTask(db, { actor: ac(ana), taskId: tForeign, date: "2026-11-19" })).rejects.toThrow("not found");
    await expect(planMyTask(db, { actor: ac(outsider, otherOrg), taskId: tC, date: "2026-11-19" })).rejects.toThrow("not found");
    await expect(planMyTask(db, { actor: ac(), taskId: tDone, date: "2026-11-19" })).rejects.toThrow("done");
    await expect(planMyTask(db, { actor: ac(), taskId: tClosed, date: "2026-11-19" })).rejects.toThrow("closed");
    await expect(planMyTask(db, { actor: ac(), taskId: tC, date: "2026-13-01" })).rejects.toThrow("valid day");
    void tCarried;
  });
});

describe("team week", () => {
  const actor = (id: string, ...p: string[]) => ({ id, organizationId: org, permissions: new Set(p) });
  it("is offered to project managers and projects.manage, not to other staff", async () => {
    expect(await teamScope(db, actor(boss))).not.toBeNull();
    expect(await teamScope(db, actor(ana, "projects.manage"))).not.toBeNull();
    expect(await teamScope(db, actor(ana))).toBeNull();
  });
  it("counts each open task on its planned day, or its due day when not planned", async () => {
    const scope = (await teamScope(db, actor(boss)))!;
    const w = await loadTeamWeek(db, { scope, organizationId: org, today: TODAY, week: TODAY, calendar: CAL, holidays: HOLIDAYS });
    const bobRow = w.people.find((p) => p.name === "bob")!;
    expect(bobRow.days.find((x) => x.date === "2026-11-20")!.plannedHours).toBe(8);
    const anaRow = w.people.find((p) => p.name === "ana")!;
    expect(anaRow.days.find((x) => x.date === "2026-11-19")!.tasks).toBeGreaterThanOrEqual(2);
    expect(anaRow.days.find((x) => x.date === "2026-11-16")!.tasks).toBe(0); // done work is not load
    expect(w.people.some((p) => p.name === "outsider")).toBe(false);
  });
});

describe("loadTone and landsOnMyWeek", () => {
  it("names a day's load", () => {
    expect(loadTone(0, 9)).toBe("free");
    expect(loadTone(5, 9)).toBe("ok");
    expect(loadTone(8, 9)).toBe("full");
    expect(loadTone(10, 9)).toBe("over");
    expect(loadTone(0, 0)).toBe("off");
    expect(loadTone(2, 0)).toBe("over");
  });
  it("sends delivery staff to My week and sales, HR, finance and owners to the dashboard", () => {
    expect(landsOnMyWeek(new Set(["projects.view", "tasks.edit"]))).toBe(true);
    expect(landsOnMyWeek(new Set(["projects.view", "crm.view"]))).toBe(false);
    expect(landsOnMyWeek(new Set(["projects.view", "hr.view"]))).toBe(false);
    expect(landsOnMyWeek(new Set(["projects.view", "dashboard.executive"]))).toBe(false);
    expect(landsOnMyWeek(new Set(["self.leave"]))).toBe(false);
  });
});

describe("reorderColumn (board order)", () => {
  it("saves the order of a whole column and refuses a stale or foreign list", async () => {
    const col = await db.task.findMany({ where: { projectId: proj, status: "TODO", parentId: null }, select: { id: true }, orderBy: { createdAt: "asc" } });
    const ids = col.map((t) => t.id).reverse();
    expect(await reorderColumn(db, { projectId: proj, status: "TODO", ids })).toBe(ids.length);
    const after = await db.task.findMany({ where: { projectId: proj, status: "TODO", parentId: null }, orderBy: { sortOrder: "asc" }, select: { id: true } });
    expect(after.map((t) => t.id)).toEqual(ids);
    await expect(reorderColumn(db, { projectId: proj, status: "TODO", ids: ids.slice(1) })).rejects.toThrow("changed");
    await expect(reorderColumn(db, { projectId: proj, status: "TODO", ids: [...ids.slice(1), tForeign] })).rejects.toThrow("changed");
    await expect(reorderColumn(db, { projectId: proj, status: "TODO", ids: [ids[0], ids[0]] })).rejects.toThrow("Nothing");
  });
});
