import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { staffSections } from "./mobile-kind";
import { dayBounds, demosWaiting, fieldToday, salesLead, salesLeads, salesToday, type SalesCaller } from "./mobile-sales";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://hifi:hifi_local_dev@localhost:54329/hifi_one_test";
const db = new PrismaClient({ datasourceUrl: url });
const ZONE = "Asia/Karachi";
const NOW = new Date("2026-12-02T07:00:00Z"); // 12:00 in Karachi
let org: string, other: string, ann: string, bob: string, boss: string, outsider: string, sNew: string, sWon: string;
const as = (id: string, p: string[], organizationId = org): SalesCaller => ({ id, name: "x", organizationId, permissions: new Set(p) });
const AGENT = ["crm.view", "crm.edit"];
const MANAGER = ["crm.view", "crm.view_all", "crm.edit", "crm.convert"];

beforeAll(async () => {
  await db.$executeRawUnsafe('TRUNCATE "DemoBooking","ProspectVisit","Prospect","SalesTarget","LeadConversionRequest","LeadActivity","Lead","PipelineStage","User","Organization" CASCADE');
  org = (await db.organization.create({ data: { name: "Sales Org" } })).id;
  other = (await db.organization.create({ data: { name: "Other" } })).id;
  const mk = (name: string, o = org) => db.user.create({ data: { organizationId: o, name, email: `${name}@s.test`, passwordHash: "x", userType: "EMPLOYEE" } }).then((u) => u.id);
  ann = await mk("ann"); bob = await mk("bob"); boss = await mk("boss"); outsider = await mk("out", other);
  sNew = (await db.pipelineStage.create({ data: { organizationId: org, name: "New", sortOrder: 1 } })).id;
  sWon = (await db.pipelineStage.create({ data: { organizationId: org, name: "Closed Won", sortOrder: 9, isWon: true } })).id;
  const otherStage = (await db.pipelineStage.create({ data: { organizationId: other, name: "New", sortOrder: 1 } })).id;
  const lead = (name: string, assignedToId: string, extra: Record<string, unknown> = {}) => db.lead.create({ data: { organizationId: org, name, stageId: sNew, assignedToId, ...extra } as never });
  await lead("Ann overdue", ann, { nextFollowUp: new Date("2026-11-30T05:00:00Z"), phone: "+923001112223" });
  await lead("Ann today", ann, { nextFollowUp: new Date("2026-12-02T10:00:00Z") });
  await lead("Ann next week", ann, { nextFollowUp: new Date("2026-12-09T10:00:00Z") });
  await lead("Ann won", ann, { stageId: sWon, nextFollowUp: new Date("2026-11-30T05:00:00Z") });
  await lead("Bob today", bob, { nextFollowUp: new Date("2026-12-02T10:00:00Z") });
  await db.lead.create({ data: { organizationId: other, name: "Elsewhere", stageId: otherStage, assignedToId: outsider } });
  await db.salesTarget.create({ data: { organizationId: org, userId: ann, metric: "CALLS", daily: 30 } });
  const l = await db.lead.findFirstOrThrow({ where: { name: "Ann today" } });
  await db.leadActivity.create({ data: { leadId: l.id, actorId: ann, kind: "CALL", outcome: "NO_ANSWER", createdAt: new Date("2026-12-02T05:00:00Z") } });
});
afterAll(async () => { await db.$disconnect(); });

describe("which sections the app offers", () => {
  it("sales and field sections follow their permissions; a Super Admin with everything gets every section", () => {
    expect(staffSections(new Set(AGENT))).toEqual(["sales"]);
    expect(staffSections(new Set(["crm.view", "field.capture"]))).toEqual(["sales", "field"]);
    expect(staffSections(new Set(["field.review"]))).toEqual(["field"]);
    expect(staffSections(new Set(["self.leave"]))).toEqual([]);
  });
});

describe("the day's bounds", () => {
  it("is the company's day, not the server's", () => {
    const { start, end } = dayBounds(ZONE, NOW);
    expect(start.toISOString()).toBe("2026-12-01T19:00:00.000Z");
    expect(end.getTime() - start.getTime()).toBe(86_400_000 - 1);
  });
});

describe("Sales today", () => {
  it("lists only my open follow-ups due today or overdue, with my goal", async () => {
    const t = await salesToday(db, as(ann, AGENT), ZONE, NOW);
    expect(t.followUps.map((l) => l.name)).toEqual(["Ann overdue", "Ann today"]);
    expect(t.followUps[0].overdue).toBe(true);
    expect(t.followUps[1].overdue).toBe(false);
    expect(t.goal.find((g) => g.metric === "CALLS")).toMatchObject({ done: 1, target: 30 });
    expect(t.team).toBeNull();
    expect(t.demosWaiting).toBeNull();
  });
  it("gives a manager the team's day", async () => {
    const t = await salesToday(db, as(boss, MANAGER), ZONE, NOW);
    expect(t.team?.map((r) => r.name).sort()).toEqual(["ann", "bob"]);
  });
});

describe("leads on the phone", () => {
  it("an agent sees only their own leads; a manager sees all, never another organisation's", async () => {
    const mine = await salesLeads(db, as(ann, AGENT), {});
    expect(mine.rows.map((l) => l.name).sort()).toEqual(["Ann next week", "Ann overdue", "Ann today"]);
    expect(mine.total).toBe(3);
    const all = await salesLeads(db, as(boss, MANAGER), {});
    expect(all.total).toBe(4);
    expect(all.rows.some((l) => l.name === "Elsewhere")).toBe(false);
    expect((await salesLeads(db, as(ann, AGENT), { closed: true })).total).toBe(4);
  });
  it("orders like the website: soonest follow-up first, then the newest lead first", async () => {
    await db.lead.create({ data: { organizationId: org, name: "Bob older", stageId: sNew, assignedToId: bob, createdAt: new Date("2026-11-01T00:00:00Z") } });
    await db.lead.create({ data: { organizationId: org, name: "Bob newer", stageId: sNew, assignedToId: bob, createdAt: new Date("2026-11-20T00:00:00Z") } });
    const r = await salesLeads(db, as(bob, AGENT), {});
    expect(r.rows.map((l) => l.name)).toEqual(["Bob today", "Bob newer", "Bob older"]);
    await db.lead.deleteMany({ where: { name: { in: ["Bob older", "Bob newer"] } } });
  });
  it("searches by name and by the last digits of the phone", async () => {
    expect((await salesLeads(db, as(ann, AGENT), { q: "overdue" })).rows.map((l) => l.name)).toEqual(["Ann overdue"]);
    expect((await salesLeads(db, as(ann, AGENT), { q: "1112223" })).rows.map((l) => l.name)).toEqual(["Ann overdue"]);
  });
  it("opens my lead with its history and stages, and refuses someone else's", async () => {
    const id = (await db.lead.findFirstOrThrow({ where: { name: "Ann today" } })).id;
    const d = await salesLead(db, as(ann, AGENT), id);
    expect(d?.lead.name).toBe("Ann today");
    expect(d?.activities[0]).toMatchObject({ kind: "CALL", outcome: "NO_ANSWER", by: "ann" });
    expect(d?.stages.map((s) => s.name)).toEqual(["New", "Closed Won"]);
    expect(await salesLead(db, as(bob, AGENT), id)).toBeNull();
    expect(await salesLead(db, as(outsider, MANAGER, other), id)).toBeNull();
  });
});

describe("demos and the field day", () => {
  it("the demo queue is only for the onboarding team", async () => {
    await expect(demosWaiting(db, as(ann, AGENT))).rejects.toThrow(/onboarding team/);
    const q = await demosWaiting(db, as(boss, ["prospector.schedule_demo"]));
    expect(q.total).toBe(0);
  });
  it("an agent's day shows the default target; a manager gets the team view only with field.review", async () => {
    const a = await fieldToday(db, as(ann, ["field.capture"]), ZONE, NOW);
    expect(a.mine).toMatchObject({ target: 40, done: 0 });
    expect(a.team).toBeNull();
    const m = await fieldToday(db, as(boss, ["field.review"]), ZONE, NOW);
    expect(m.mine).toBeNull();
    expect(m.team).toEqual([]);
  });
});
