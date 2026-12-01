import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { staffSections } from "./mobile-kind";
import { decideOnPhone, type StaffCaller } from "./mobile-staff";
import { contentItem, contentWeek, moveContent, projectDetail, projectsOverview, reassignTask, supportAct, supportDetail, supportList } from "./mobile-work";
import { financeToday, myPayslips, myVouchers, ownerToday, partnerAct, partnersInbox, submitVoucherFromPhone } from "./mobile-office";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://hifi:hifi_local_dev@localhost:54329/hifi_one_test";
const db = new PrismaClient({ datasourceUrl: url });
const TODAY = "2026-12-02";
let org: string, other: string, pm: string, designer: string, writer: string, stranger: string, outsider: string, client: string, project: string, lateTask: string, request: string, ticket: string, post: string, app: string, account: string;
const as = (id: string, p: string[], organizationId = org): StaffCaller => ({ id, name: "x", organizationId, permissions: new Set(p), isSuperAdmin: false });
const STAFF = ["projects.view", "tasks.edit"];

beforeAll(async () => {
  await db.$executeRawUnsafe('TRUNCATE "Notification","ContentEvent","ContentItem","SupportMessage","SupportRequest","ClientRequest","Deliverable","Task","ProjectMember","Project","PayrollItem","PayrollRun","PartnerApplication","PartnerInquiry","ExpenseVoucher","Account","NumberSequence","Client","User","Organization" CASCADE');
  org = (await db.organization.create({ data: { name: "Work Org" } })).id;
  other = (await db.organization.create({ data: { name: "Other" } })).id;
  const mk = (name: string, o = org) => db.user.create({ data: { organizationId: o, name, email: `${name}@w.test`, passwordHash: "x", userType: "EMPLOYEE" } }).then((u) => u.id);
  pm = await mk("pm"); designer = await mk("designer"); writer = await mk("writer"); stranger = await mk("stranger"); outsider = await mk("outsider", other);
  client = (await db.client.create({ data: { organizationId: org, name: "Food Co" } })).id;
  const portal = (await db.user.create({ data: { organizationId: org, name: "Client Sam", email: "sam@food.test", passwordHash: "x", userType: "CLIENT", clientId: client } })).id;
  project = (await db.project.create({ data: { organizationId: org, number: "PRJ-1", name: "Food Co social", clientId: client, managerId: pm, members: { create: [{ userId: pm }, { userId: designer, role: "Designer" }] } } })).id;
  await db.project.create({ data: { organizationId: other, number: "PRJ-1", name: "Elsewhere", managerId: outsider } });
  lateTask = (await db.task.create({ data: { projectId: project, title: "Late banner", dueDate: new Date("2026-11-28T00:00:00Z"), assigneeId: pm } })).id;
  await db.task.create({ data: { projectId: project, title: "Done logo", status: "DONE" } });
  request = (await db.clientRequest.create({ data: { organizationId: org, projectId: project, clientId: client, createdById: portal, title: "Eid post" } })).id;
  ticket = (await db.supportRequest.create({ data: { organizationId: org, number: "SUP-0001", clientId: client, createdById: portal, subject: "Login broken", messages: { create: { authorId: portal, body: "Cannot sign in" } } } })).id;
  post = (await db.contentItem.create({ data: { organizationId: org, clientId: client, projectId: project, platform: "INSTAGRAM", platforms: ["INSTAGRAM"], title: "Eid reel", copy: "Eid Mubarak", postType: "REEL", plannedDate: "2026-12-03", createdById: writer, assignedToId: writer } })).id;
  app = (await db.partnerApplication.create({ data: { organizationId: org, name: "Ali", email: "ali@p.test", phone: "+923001234567", city: "Lahore", country: "Pakistan", professionKind: "STUDENT", typeKey: "REFERRAL", solutionCodes: [], termsAcceptedAt: new Date() } })).id;
  const run = await db.payrollRun.create({ data: { organizationId: org, period: "2026-11", currency: "PKR", status: "APPROVED" } });
  const draft = await db.payrollRun.create({ data: { organizationId: org, period: "2026-12", currency: "PKR" } });
  const line = { workingDays: 22, unpaidDays: "0", basic: "50000", allowance: "5000", unpaidDeduction: "0", gross: "55000", taxPercent: "0", tax: "0", net: "55000" };
  await db.payrollItem.createMany({ data: [{ runId: run.id, userId: designer, ...line }, { runId: draft.id, userId: designer, ...line }, { runId: run.id, userId: pm, ...line, net: "90000" }] });
  account = (await db.account.create({ data: { organizationId: org, code: "6100", name: "Travel", type: "OPEX" } })).id;
});
afterAll(async () => { await db.$disconnect(); });

describe("sections for every role", () => {
  it("a Super Admin with every permission gets every section except My team (HR already sees everyone)", () => {
    const all = new Set(["dashboard.executive", "crm.view", "field.capture", "projects.view", "support.view", "content.view", "finance.view", "hr.view", "attendance.view_all", "leave.approve", "partners.manage"]);
    expect(staffSections(all)).toEqual(["owner", "sales", "field", "projects", "content", "finance", "hr", "partners"]);
    expect(staffSections(new Set(["support.view"]))).toEqual(["projects"]);
    expect(staffSections(new Set(["self.leave", "self.payslip"]))).toEqual([]);
  });
});

describe("Projects on the phone", () => {
  it("lists only projects I manage or work on, with late tasks and client requests counted", async () => {
    const o = await projectsOverview(db, as(designer, STAFF), TODAY);
    expect(o.projects.map((p) => p.name)).toEqual(["Food Co social"]);
    expect(o.projects[0]).toMatchObject({ tasks: 2, done: 1, progress: 50, overdue: 1, requests: 1 });
    expect((await projectsOverview(db, as(stranger, STAFF), TODAY)).projects).toEqual([]);
    expect(await projectDetail(db, as(stranger, STAFF), project, TODAY)).toBeNull();
    expect(await projectDetail(db, as(outsider, [...STAFF, "projects.view_all"], other), project, TODAY)).toBeNull();
    await expect(projectsOverview(db, as(designer, ["tasks.edit"]), TODAY)).rejects.toThrow(/access/);
  });
  it("the manager reassigns a task to someone on the team; a team member cannot", async () => {
    const d = await projectDetail(db, as(pm, STAFF), project, TODAY);
    expect(d?.canReassign).toBe(true);
    expect(d?.team.map((t) => t.name).sort()).toEqual(["designer", "pm"]);
    expect((await projectDetail(db, as(designer, STAFF), project, TODAY))?.canReassign).toBe(false);
    await expect(reassignTask(db, as(designer, STAFF), { taskId: lateTask, userId: designer })).rejects.toThrow();
    await expect(reassignTask(db, as(pm, STAFF), { taskId: lateTask, userId: stranger })).rejects.toThrow();
    const r = await reassignTask(db, as(pm, STAFF), { taskId: lateTask, userId: designer });
    expect(r.audit).toMatchObject({ action: "task.bulk_assign", entityId: lateTask });
    expect((await db.task.findUniqueOrThrow({ where: { id: lateTask } })).assigneeId).toBe(designer);
    expect(await db.notification.count({ where: { userId: designer, kind: "task.assigned" } })).toBe(1);
  });
  it("only the project manager decides a client request, and declining needs a reason the client is told", async () => {
    await expect(decideOnPhone(db, { ...as(designer, STAFF), isSuperAdmin: false }, { kind: "clientRequests", id: request, decision: "reject", note: "No budget" })).rejects.toThrow(/project manager/);
    await expect(decideOnPhone(db, as(pm, STAFF), { kind: "clientRequests", id: request, decision: "reject", note: "" })).rejects.toThrow(/why/);
    await expect(decideOnPhone(db, as(pm, ["tasks.edit"]), { kind: "clientRequests", id: request, decision: "approve" })).rejects.toThrow(/access/);
    const r = await decideOnPhone(db, as(pm, STAFF), { kind: "clientRequests", id: request, decision: "approve" });
    expect(r.audit.action).toBe("client_request.approve");
    const req = await db.clientRequest.findUniqueOrThrow({ where: { id: request } });
    expect(req.status).toBe("APPROVED");
    expect((await db.task.findUniqueOrThrow({ where: { id: req.taskId! } })).clientVisible).toBe(true);
  });
});

describe("Support on the phone", () => {
  it("support.view reads, support.manage replies; internal notes never notify the client", async () => {
    await expect(supportList(db, as(designer, STAFF), {})).rejects.toThrow(/access/);
    const l = await supportList(db, as(designer, ["support.view"]), {});
    expect(l).toMatchObject({ unassigned: 1, canManage: false });
    await expect(supportAct(db, as(designer, ["support.view"]), ticket, { op: "reply", body: "Hi" })).rejects.toThrow(/access/);
    const mgr = as(designer, ["support.view", "support.manage"]);
    await supportAct(db, mgr, ticket, { op: "reply", body: "Looking now", internal: true });
    expect(await db.notification.count({ where: { kind: "support.reply" } })).toBe(0);
    await supportAct(db, mgr, ticket, { op: "reply", body: "Fixed, try again" });
    expect(await db.notification.count({ where: { kind: "support.reply" } })).toBe(1);
    const r = await supportAct(db, mgr, ticket, { op: "status", status: "RESOLVED" });
    expect(r.audit).toMatchObject({ action: "support.update", after: { status: "RESOLVED" } });
    const d = await supportDetail(db, mgr, ticket);
    expect(d?.messages.map((m) => m.internal)).toEqual([false, true, false]);
    expect(await supportDetail(db, as(outsider, ["support.view"], other), ticket)).toBeNull();
  });
});

describe("Content on the phone", () => {
  it("shows the week's posts I may see and moves them through the workflow with the website's permissions", async () => {
    const w = await contentWeek(db, as(writer, ["content.view", "content.manage"]), TODAY);
    expect(w.week.map((p) => p.title)).toEqual(["Eid reel"]);
    expect((await contentWeek(db, as(stranger, ["content.view"]), TODAY)).week).toEqual([]);
    expect(await contentItem(db, as(stranger, ["content.view"]), post)).toBeNull();
    await expect(moveContent(db, as(writer, ["content.view"]), post, "INTERNAL_REVIEW")).rejects.toThrow(/access/);
    expect((await contentItem(db, as(writer, ["content.view", "content.manage"]), post))?.moves.map((m) => m.to)).toEqual(["INTERNAL_REVIEW"]);
    const r = await moveContent(db, as(writer, ["content.view", "content.manage"]), post, "INTERNAL_REVIEW");
    expect(r.audit.action).toBe("content.internal_review");
    await expect(moveContent(db, as(writer, ["content.view", "content.manage"]), post, "DRAFT")).rejects.toThrow(/reason/);
  });
});

describe("Owner, Finance and Partners", () => {
  it("each needs its own permission", async () => {
    await expect(ownerToday(db, as(pm, ["finance.view"]), TODAY)).rejects.toThrow(/access/);
    await expect(financeToday(db, as(pm, ["dashboard.executive"]), TODAY)).rejects.toThrow(/access/);
    await expect(partnersInbox(db, as(pm, ["finance.view"]))).rejects.toThrow(/access/);
    const o = await ownerToday(db, as(pm, ["dashboard.executive"]), TODAY);
    expect(o.collected).toBeNull(); // money figures need finance.view too
    expect(o.activeProjects).toBe(1);
    const f = await financeToday(db, as(pm, ["finance.view"]), TODAY);
    expect(f).toMatchObject({ today: [], invoices: [], vouchers: null });
  });
  it("rejecting an application needs a reason; approving stays on the website", async () => {
    const mgr = as(pm, ["partners.manage"]);
    expect((await partnersInbox(db, mgr)).applications.map((a) => a.name)).toEqual(["Ali"]);
    await expect(partnerAct(db, mgr, { op: "reject", id: app, reason: "" })).rejects.toThrow(/reason/);
    await partnerAct(db, mgr, { op: "reject", id: app, reason: "Not in our area yet" });
    expect((await partnersInbox(db, mgr)).applications).toEqual([]);
  });
});

describe("Me: pay and expenses", () => {
  it("shows only my own payslips from approved runs", async () => {
    const mine = await myPayslips(db, as(designer, ["self.payslip"]));
    expect(mine.map((p) => p.period)).toEqual(["2026-11"]);
    expect(mine[0].net).toBe("55000");
    await expect(myPayslips(db, as(designer, ["self.leave"]))).rejects.toThrow(/access/);
  });
  it("submits an expense voucher through the website's service and tells the reviewers", async () => {
    const me = as(designer, ["self.expense"]);
    await expect(submitVoucherFromPhone(db, me, { date: TODAY, payee: "Careem", description: "Client visit", expenseAccountId: account, currency: "PKR", amount: "-5" })).rejects.toThrow(/positive/);
    const r = await submitVoucherFromPhone(db, me, { date: TODAY, payee: "Careem", description: "Client visit", expenseAccountId: account, currency: "PKR", amount: "850" });
    expect(r.audit.action).toBe("expense.submit");
    const v = await myVouchers(db, me);
    expect(v.rows.map((x) => [x.payee, x.amount, x.status])).toEqual([["Careem", "850", "SUBMITTED"]]);
    expect((await myVouchers(db, as(pm, ["self.expense"]))).rows).toEqual([]);
  });
});
