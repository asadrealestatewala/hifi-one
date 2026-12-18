import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { heldFor, loadTeamWork } from "./team-work";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://hifi:hifi_local_dev@localhost:54329/hifi_one_test";
const db = new PrismaClient({ datasourceUrl: url });
let org: string, otherOrg: string, pm: string, cmo: string, des: string, ed: string, mine: string, others: string, closed: string;

beforeAll(async () => {
  await db.$executeRawUnsafe('TRUNCATE "TaskComment","Task","ProjectMember","Project","User","Organization" CASCADE');
  org = (await db.organization.create({ data: { name: "Team Org" } })).id;
  otherOrg = (await db.organization.create({ data: { name: "Other Org" } })).id;
  const mk = (e: string, o = org) => db.user.create({ data: { organizationId: o, email: e, name: e.split("@")[0], passwordHash: "x" } }).then((u) => u.id);
  pm = await mk("pm@t.test"); cmo = await mk("cmo@t.test"); des = await mk("designer@t.test"); ed = await mk("editor@t.test");
  const mkp = (n: string, managerId: string, status: "ACTIVE" | "COMPLETED" = "ACTIVE", o = org) => db.project.create({ data: { organizationId: o, number: n, name: n, managerId, status } }).then((p) => p.id);
  mine = await mkp("PRJ-A", pm); others = await mkp("PRJ-B", ed); closed = await mkp("PRJ-C", pm, "COMPLETED");
});
afterAll(async () => { await db.$disconnect(); });

describe("waiting on my team", () => {
  it("lists open tasks held by others in projects I manage or tasks I created, longest held first", async () => {
    const t = (title: string, d: Record<string, unknown>) => db.task.create({ data: { title, ...d } as never });
    await t("Reel edit", { projectId: mine, assigneeId: ed, assignedAt: new Date("2026-12-10T09:00:00Z") });
    await t("Carousel", { projectId: mine, assigneeId: des, assignedAt: new Date("2026-12-15T09:00:00Z") });
    await t("My own", { projectId: mine, assigneeId: pm });
    await t("Unassigned", { projectId: mine });
    await t("Done one", { projectId: mine, assigneeId: des, status: "DONE" });
    await t("Closed project", { projectId: closed, assigneeId: des });
    await t("Not mine", { projectId: others, assigneeId: des });
    await t("I assigned it", { projectId: others, assigneeId: des, createdById: pm, assignedAt: new Date("2026-12-12T09:00:00Z") });
    const r = await loadTeamWork(db, { organizationId: org, userId: pm });
    expect(r.count).toBe(3);
    expect(r.rows.map((x) => x.title)).toEqual(["Reel edit", "I assigned it", "Carousel"]);
    expect(r.rows[0].assignee.name).toBe("editor");
  });

  it("shows nothing to someone who manages nothing, or to another organization", async () => {
    expect((await loadTeamWork(db, { organizationId: org, userId: cmo })).count).toBe(0);
    expect((await loadTeamWork(db, { organizationId: otherOrg, userId: pm })).count).toBe(0);
  });

  it("says how long the task has been held", () => {
    const now = new Date("2026-12-18T12:00:00Z");
    expect(heldFor(new Date("2026-12-18T11:30:00Z"), now)).toBe("under an hour");
    expect(heldFor(new Date("2026-12-18T07:00:00Z"), now)).toBe("5 hours");
    expect(heldFor(new Date("2026-12-17T11:00:00Z"), now)).toBe("1 day");
    expect(heldFor(new Date("2026-12-10T12:00:00Z"), now)).toBe("8 days");
  });
});
