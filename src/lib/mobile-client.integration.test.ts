import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { mobileKind } from "./mobile-kind";
import { clientApprovals, clientComment, clientDecide, clientHome, clientInvoices, clientMessage, clientNewRequest, clientProject, clientProjects, clientRequest, clientRequestReply, clientRequests } from "./mobile-client";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://hifi:hifi_local_dev@localhost:54329/hifi_one_test";
const db = new PrismaClient({ datasourceUrl: url });
let org: string, acme: string, beta: string, pm: string, project: string, betaProject: string, visible: string, hidden: string;
let me: { id: string; organizationId: string; clientId: string }, them: { id: string; organizationId: string; clientId: string };

beforeAll(async () => {
  await db.$executeRawUnsafe('TRUNCATE "Notification","SupportMessage","SupportRequest","ContentItem","Deliverable","TaskComment","Task","ProjectMember","Project","Invoice","Client","User","Organization" CASCADE');
  org = (await db.organization.create({ data: { name: "Mobile Org" } })).id;
  acme = (await db.client.create({ data: { organizationId: org, name: "Acme", currency: "USD" } })).id;
  beta = (await db.client.create({ data: { organizationId: org, name: "Beta", currency: "USD" } })).id;
  const u = (name: string, extra: Record<string, string> = {}) => db.user.create({ data: { organizationId: org, email: `${name}@mc.test`, name, passwordHash: "x", ...extra } }).then((x) => x.id);
  pm = await u("pm");
  me = { id: await u("acme-user", { userType: "CLIENT", clientId: acme }), organizationId: org, clientId: acme };
  them = { id: await u("beta-user", { userType: "CLIENT", clientId: beta }), organizationId: org, clientId: beta };
  await db.client.update({ where: { id: acme }, data: { projectManagerId: pm } });
  project = (await db.project.create({ data: { organizationId: org, number: "P1", name: "Acme site", clientId: acme, managerId: pm, status: "ACTIVE" } })).id;
  betaProject = (await db.project.create({ data: { organizationId: org, number: "P2", name: "Beta site", clientId: beta, managerId: pm } })).id;
  visible = (await db.task.create({ data: { projectId: project, title: "Homepage", clientVisible: true, createdById: pm } })).id;
  hidden = (await db.task.create({ data: { projectId: project, title: "Internal cleanup", clientVisible: false, status: "DONE" } })).id;
  await db.taskComment.create({ data: { taskId: visible, authorId: pm, body: "Margin talk", internal: true } });
  await db.deliverable.create({ data: { organizationId: org, projectId: project, title: "Logo options", status: "PENDING", version: 1, requestedAt: new Date(), createdById: pm } });
  await db.deliverable.create({ data: { organizationId: org, projectId: project, title: "Draft brochure", status: "DRAFT", createdById: pm } });
  await db.deliverable.create({ data: { organizationId: org, projectId: betaProject, title: "Beta banner", status: "PENDING", createdById: pm } });
  await db.contentItem.create({ data: { organizationId: org, clientId: acme, platform: "INSTAGRAM", platforms: ["INSTAGRAM"], title: "Eid post", copy: "Eid Mubarak", status: "CLIENT_REVIEW", plannedDate: "2026-12-05", createdById: pm } });
  await db.contentItem.create({ data: { organizationId: org, clientId: acme, platform: "FACEBOOK", title: "Still a draft", copy: "x", status: "DRAFT", createdById: pm } });
});
afterAll(async () => { await db.$disconnect(); });

describe("who gets which part of the app", () => {
  it("staff get the staff screens, clients the client area, partners and vendors their portal; nobody else gets in", () => {
    expect(mobileKind({ userType: "EMPLOYEE" })).toBe("staff");
    expect(mobileKind({ userType: "CLIENT", clientId: "c1" })).toBe("client");
    expect(mobileKind({ userType: "CLIENT", clientId: null })).toBeNull();
    expect(mobileKind({ userType: "VENDOR" })).toBeNull();
    expect(mobileKind({ userType: "VENDOR", vendorId: "v1" })).toBe("vendor");
    expect(mobileKind({ userType: "PARTNER" })).toBe("partner");
    expect(mobileKind({ userType: "INVESTOR" })).toBeNull();
  });
});

describe("the client area", () => {
  it("home shows the client's own numbers and project manager", async () => {
    const h = await clientHome(db, me);
    expect(h.clientName).toBe("Acme");
    expect(h.manager?.name).toBe("pm");
    expect(h.activeProjects).toBe(1);
    expect(h.approvalsWaiting).toBe(2); // one deliverable, one post; drafts and the other client's work never count
    expect(h.outstanding).toEqual([]);
  });

  it("projects show only the client's own work, shared tasks and shared comments", async () => {
    expect((await clientProjects(db, me)).map((p) => p.name)).toEqual(["Acme site"]);
    const p = await clientProject(db, me, project);
    expect(p?.tasks.map((t) => t.title)).toEqual(["Homepage"]);
    expect(p?.tasks[0].comments).toEqual([]);
    expect(p?.progress).toBe(50);
    expect(await clientProject(db, me, betaProject)).toBeNull();
    expect(await clientProject(db, them, project)).toBeNull();
  });

  it("a comment goes on a shared task only, and the team is told", async () => {
    await clientComment(db, me, visible, "Please add a contact form");
    expect((await clientProject(db, me, project))?.tasks[0].comments.map((c) => [c.body, c.mine])).toEqual([["Please add a contact form", true]]);
    await expect(clientComment(db, me, hidden, "hello")).rejects.toThrow(/not found/i);
    await expect(clientComment(db, them, visible, "hello")).rejects.toThrow(/not found/i);
    expect(await db.notification.count({ where: { userId: pm } })).toBeGreaterThan(0);
  });

  it("invoices show issued ones only", async () => {
    expect(await clientInvoices(db, me)).toEqual([]);
  });

  it("approvals list only what waits for this client, and decisions go through the owning services", async () => {
    const a = await clientApprovals(db, me);
    expect(a.deliverables.map((d) => d.title)).toEqual(["Logo options"]);
    expect(a.posts.map((p) => p.title)).toEqual(["Eid post"]);
    const betaBanner = await db.deliverable.findFirstOrThrow({ where: { title: "Beta banner" } });
    await expect(clientDecide(db, me, { type: "deliverable", id: betaBanner.id, decision: "approve", note: "" })).rejects.toThrow(/Not found/);
    await expect(clientDecide(db, me, { type: "post", id: a.posts[0].id, decision: "changes", note: "no" })).rejects.toThrow(/what you would like changed/);
    await expect(clientDecide(db, them, { type: "post", id: a.posts[0].id, decision: "approve", note: "" })).rejects.toThrow();
    await expect(clientDecide(db, me, { type: "other", id: "x", decision: "approve", note: "" })).rejects.toThrow(/Unknown item/);
    await clientDecide(db, me, { type: "deliverable", id: a.deliverables[0].id, decision: "approve", note: "" });
    await clientDecide(db, me, { type: "post", id: a.posts[0].id, decision: "changes", note: "Use the green logo" });
    expect((await db.deliverable.findUniqueOrThrow({ where: { id: a.deliverables[0].id } })).status).toBe("APPROVED");
    expect((await db.contentItem.findUniqueOrThrow({ where: { id: a.posts[0].id } })).status).toBe("CHANGES_REQUESTED");
    expect((await clientHome(db, me)).approvalsWaiting).toBe(0);
  });

  it("requests: open, read, reply, and never another client's", async () => {
    await expect(clientNewRequest(db, me, { subject: "Hi", body: "short", priority: "NORMAL", projectId: null })).rejects.toThrow(/short subject/);
    await expect(clientNewRequest(db, me, { subject: "New page", body: "Please add an about page", priority: "HIGH", projectId: betaProject })).rejects.toThrow(/your projects/);
    const r = await clientNewRequest(db, me, { subject: "New page", body: "Please add an about page", priority: "HIGH", projectId: project });
    expect((await clientRequests(db, me)).map((x) => x.subject)).toEqual(["New page"]);
    expect(await clientRequests(db, them)).toEqual([]);
    await clientRequestReply(db, me, r.id, "Also a team photo");
    expect((await clientRequest(db, me, r.id))?.messages.map((m) => m.body)).toEqual(["Please add an about page", "Also a team photo"]);
    expect(await clientRequest(db, them, r.id)).toBeNull();
    await expect(clientRequestReply(db, them, r.id, "hello")).rejects.toThrow(/not found/);
  });

  it("passes the services' own messages through and hides anything else", () => {
    expect(clientMessage(new Error("database exploded"))).toBeNull();
  });
});
