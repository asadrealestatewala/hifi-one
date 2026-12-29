// Connected calls and "one number, one record" (DECISIONS.md 2026-12-28)
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { connectedCallCount, connectedCallCounts, logConnectedCall, refusedNumberCounts, withRefusalRecord, REFUSED_ACTION } from "./connected-calls";
import { addProspect } from "./prospect-manual";
import { prospectsWithKey } from "./lead-duplicates";
import { myTargetToday } from "./my-target";
import { setAgentProfile } from "./field-visits";
import { logOutreach } from "./prospect-crm";
import type { Actor } from "./prospector";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://hifi:hifi_local_dev@localhost:54329/hifi_one_test";
const db = new PrismaClient({ datasourceUrl: url });
let org: string, naghma: Actor, zara: Actor, mgr: Actor, viewer: Actor, agentify: string, velocity: string;
const NOW = new Date("2026-12-28T06:00:00Z"); // 11:00 in Karachi
const DAY = { gte: new Date("2026-12-27T19:00:00Z"), lt: new Date("2026-12-28T19:00:00Z") };
const actor = (id: string, perms: string[]): Actor => ({ id, organizationId: org, permissions: new Set(perms) });
const call = (a: Actor, over: Record<string, string> = {}) => logConnectedCall(db, a, { business: "Zameen Estate", contactName: "Bilal", phone: "0300 1110001", country: "PK", outcome: "NOT_INTERESTED", ...over }, NOW);
const fails = (p: Promise<unknown>, text: RegExp) => expect(p).rejects.toThrow(text);

beforeAll(async () => {
  await db.$executeRawUnsafe('TRUNCATE "AuditLog","ProspectOutreach","ProspectVisit","Prospect","SalesAgentProfile","SaasProduct","SuppressedContact","LeadKey","ContactActivity","Contact","LeadActivity","Lead","Client","PipelineStage","CrmSettings","Notification","UserRole","RolePermission","Permission","Role","User","Organization" CASCADE');
  org = (await db.organization.create({ data: { name: "Calls Org" } })).id;
  const mk = async (email: string, name: string) => (await db.user.create({ data: { organizationId: org, email, name, passwordHash: "x" } })).id;
  const [n, z, m, v] = await Promise.all([mk("n@c.test", "Naghma Riaz"), mk("z@c.test", "Zara Agent"), mk("m@c.test", "Mona Manager"), mk("v@c.test", "Vic Viewer")]);
  await db.pipelineStage.create({ data: { organizationId: org, name: "New", sortOrder: 1, probability: 10 } });
  agentify = (await db.saasProduct.create({ data: { organizationId: org, code: "AGENTIFY", name: "Agentify ERP", businessLabel: "Real estate agency" } })).id;
  velocity = (await db.saasProduct.create({ data: { organizationId: org, code: "VELOCITY", name: "Velocity ERP", businessLabel: "Car dealer" } })).id;
  naghma = actor(n, ["crm.view", "crm.edit"]);
  zara = actor(z, ["crm.view", "crm.edit"]);
  mgr = actor(m, ["crm.view", "crm.edit", "crm.view_all", "field.review"]);
  viewer = actor(v, ["crm.view"]);
  await setAgentProfile(db, mgr, { userId: naghma.id, productId: agentify, kind: "OFFICE", dailyVisitTarget: 80 });
  await setAgentProfile(db, mgr, { userId: zara.id, productId: velocity, kind: "OFFICE", dailyVisitTarget: null });
});
afterAll(async () => { await db.$disconnect(); });

describe("Log a call", () => {
  it("not interested: saves the business as a closed prospect of her Solution, with the contact person and the call on record", async () => {
    const r = await call(naghma);
    expect(r).toMatchObject({ outcome: "NOT_INTERESTED", leadId: null });
    const p = await db.prospect.findUniqueOrThrow({ where: { id: r.prospectId } });
    expect(p).toMatchObject({ name: "Zameen Estate", contactName: "Bilal", phone: "+923001110001", status: "NOT_INTERESTED", productId: agentify, sourceLabel: "COLD_CALL", addedById: naghma.id });
    expect(await db.prospectOutreach.findMany({ where: { prospectId: r.prospectId }, select: { channel: true, result: true, outcome: true } })).toEqual([{ channel: "CALL", result: "SPOKE", outcome: "NOT_INTERESTED" }]);
  });
  it("interested: the business becomes her lead at once", async () => {
    const r = await call(naghma, { business: "Bahria Homes", contactName: "Sadia", phone: "0321 2220002", outcome: "INTERESTED" });
    expect(r.leadId).toBeTruthy();
    const lead = await db.lead.findUniqueOrThrow({ where: { id: r.leadId! } });
    expect(lead.assignedToId).toBe(naghma.id);
    expect(lead.tags).toContain("product:agentify");
    expect((await db.prospect.findUniqueOrThrow({ where: { id: r.prospectId } })).status).toBe("SENT_TO_CRM");
  });
  it("needs a business, the person spoken to, the number and what they said", async () => {
    await fails(call(naghma, { business: "", phone: "0300 3330003" }), /business name/);
    await fails(call(naghma, { contactName: "", phone: "0300 3330003" }), /person you spoke to/);
    await fails(call(naghma, { phone: "" }), /number you called/);
    await fails(call(naghma, { phone: "0300 3330003", outcome: "NO_ANSWER" }), /interested or not interested/);
  });
  it("is refused without crm.edit", async () => {
    await fails(call(viewer, { phone: "0300 4440004" }), /permission/);
  });
});

describe("one number, one record", () => {
  it("the same number, however it is written, cannot be logged again by anyone, for any Solution", async () => {
    await fails(call(naghma, { business: "Other name", phone: "+92 300 111 0001" }), /already in Prospector/);
    await fails(call(zara, { business: "Zameen Motors", phone: "923001110001" }), /already a prospect|belongs to another team member/);
    await fails(call(zara, { business: "Bahria Cars", phone: "0321-2220002" }), /already/);
    expect(await db.prospect.count()).toBe(2);
  });
  it("finds a prospect whose number was stored as typed, with spaces and dashes", async () => {
    await db.prospect.create({ data: { organizationId: org, placeId: "places:typed", name: "Typed Realty", phone: "0333 555-0005", status: "NEW" } });
    expect(await prospectsWithKey(db, org, { phone: "+923335550005" })).toHaveLength(1);
    await fails(call(naghma, { business: "Typed Realty", phone: "03335550005" }), /already/);
  });
  it("a sales agent cannot confirm past a lead duplicate even when the setting is Warn or Off; a manager can in Warn", async () => {
    const stage = await db.pipelineStage.findFirstOrThrow({ where: { organizationId: org } });
    await db.lead.create({ data: { organizationId: org, name: "Old lead", phone: "+923006660006", stageId: stage.id } });
    for (const mode of ["WARN", "OFF"]) {
      await db.crmSettings.upsert({ where: { organizationId: org }, create: { organizationId: org, duplicateMode: mode }, update: { duplicateMode: mode } });
      await fails(call(naghma, { business: "Old lead again", phone: "0300 6660006" }), /lead with this phone number already exists/);
    }
    await db.crmSettings.update({ where: { organizationId: org }, data: { duplicateMode: "BLOCK" } });
  });
});

describe("the day's count", () => {
  it("counts each business once, only picked-up phone calls, in the company's day; My day shows it against her 80", async () => {
    // Log contact on an assigned prospect counts the same way; a second call to the same business, no answer and WhatsApp do not
    const p = await db.prospect.create({ data: { organizationId: org, placeId: "places:assigned", name: "Assigned Realty", phone: "+923007770007", status: "ASSIGNED", assignedToId: naghma.id, productId: agentify } });
    await logOutreach(db, naghma, p.id, { outcome: "CONTACTED", channel: "CALL", result: "NO_ANSWER", now: NOW });
    await logOutreach(db, naghma, p.id, { outcome: "CONTACTED", channel: "WHATSAPP", result: "SPOKE", now: NOW });
    expect(await connectedCallCount(db, org, naghma.id, DAY.gte, DAY.lt)).toBe(2);
    await logOutreach(db, naghma, p.id, { outcome: "CONTACTED", channel: "CALL", result: "SPOKE", now: NOW });
    await db.prospectOutreach.create({ data: { organizationId: org, prospectId: p.id, userId: naghma.id, outcome: "CONTACTED", channel: "CALL", result: "SPOKE", createdAt: NOW } });
    expect(await connectedCallCount(db, org, naghma.id, DAY.gte, DAY.lt)).toBe(3);
    // yesterday's call is not today's
    await db.prospectOutreach.create({ data: { organizationId: org, prospectId: p.id, userId: zara.id, outcome: "CONTACTED", channel: "CALL", result: "SPOKE", createdAt: new Date("2026-12-27T18:00:00Z") } });
    expect((await connectedCallCounts(db, org, DAY.gte, DAY.lt)).get(zara.id)).toBeUndefined();
    const lines = await myTargetToday(db, { organizationId: org, userId: naghma.id, date: "2026-12-28", timeZone: "Asia/Karachi" });
    expect(lines).toEqual([{ key: "CONNECTED_CALLS", label: "Agentify ERP connected calls", done: 3, target: 80, href: "/leads/prospector" }]);
  });
});

describe("refused numbers are put on record (DECISIONS.md 2026-12-29)", () => {
  const LATER = new Date("2026-12-28T10:00:00Z"); // 15:00 in Karachi
  const logged = (a: Actor, over: Record<string, string>) => withRefusalRecord(db, a, { via: "LOG_CALL", business: over.business, outcome: over.outcome ?? "NOT_INTERESTED" }, () => logConnectedCall(db, a, { business: "x", contactName: "Ali", country: "PK", outcome: "NOT_INTERESTED", ...over }, LATER), LATER);
  it("a number already in the CRM is still refused, but the attempt is recorded with what it matched, never the number", async () => {
    await fails(logged(naghma, { business: "Zameen Again", phone: "0300 1110001" }), /already in Prospector/);
    const row = await db.auditLog.findFirstOrThrow({ where: { action: REFUSED_ACTION, actorId: naghma.id } });
    const existing = await db.prospect.findFirstOrThrow({ where: { phone: "+923001110001" } });
    expect(row).toMatchObject({ organizationId: org, entity: "Prospect", entityId: existing.id });
    expect(row.after).toEqual({ via: "LOG_CALL", matched: "PROSPECT", existingId: existing.id, business: "Zameen Again", outcome: "NOT_INTERESTED" });
    expect(JSON.stringify(row.after)).not.toMatch(/1110001/);
    expect(await db.prospect.count({ where: { phone: "+923001110001" } })).toBe(1);
  });
  it("Add prospect and lead matches are recorded too; another team member's prospect is named only by its id", async () => {
    await fails(withRefusalRecord(db, zara, { via: "ADD_PROSPECT", business: "Zameen Motors" }, () => addProspect(db, zara, { name: "Zameen Motors", phone: "923001110001", country: "PK", source: "OTHER" }, LATER), LATER), /another team member/);
    await fails(logged(naghma, { business: "Old lead again", phone: "0300 6660006" }), /lead with this phone number/);
    const rows = await db.auditLog.findMany({ where: { action: REFUSED_ACTION }, orderBy: { createdAt: "asc" }, select: { actorId: true, after: true } });
    expect(rows.slice(1).map((r) => [r.actorId, (r.after as { via: string; matched: string }).via, (r.after as { matched: string }).matched])).toEqual([[zara.id, "ADD_PROSPECT", "PROSPECT"], [naghma.id, "LOG_CALL", "LEAD"]]);
  });
  it("an ordinary form mistake is not a refusal and leaves nothing behind", async () => {
    const before = await db.auditLog.count({ where: { action: REFUSED_ACTION } });
    await fails(logged(naghma, { business: "", phone: "0300 8880008" }), /business name/);
    await fails(logged(viewer, { business: "No rights", phone: "0300 1110001" }), /permission/);
    expect(await db.auditLog.count({ where: { action: REFUSED_ACTION } })).toBe(before);
  });
  it("is counted per person for the day, beside the calls and never inside them; My day shows it", async () => {
    const m = await refusedNumberCounts(db, org, DAY.gte, DAY.lt);
    expect(m.get(naghma.id)).toBe(2);
    expect(m.get(zara.id)).toBe(1);
    expect(await connectedCallCount(db, org, naghma.id, DAY.gte, DAY.lt)).toBe(3);
    expect((await refusedNumberCounts(db, org, DAY.gte, DAY.lt, [zara.id])).has(naghma.id)).toBe(false);
    const lines = await myTargetToday(db, { organizationId: org, userId: naghma.id, date: "2026-12-28", timeZone: "Asia/Karachi" });
    expect(lines).toEqual([{ key: "CONNECTED_CALLS", label: "Agentify ERP connected calls", done: 3, target: 80, refused: 2, href: "/leads/prospector" }]);
  });
});
