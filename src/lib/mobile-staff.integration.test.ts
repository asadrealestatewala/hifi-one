import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { isApprover, staffSections } from "./mobile-kind";
import { MobileStaffError, decideOnPhone, hrCircular, hrCirculars, hrPeople, hrPerson, hrToday, issueFromPhone, myTeam, returnFromPhone, sendFromPhone, staffApprovals, staffMessage, type StaffCaller } from "./mobile-staff";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://hifi:hifi_local_dev@localhost:54329/hifi_one_test";
const db = new PrismaClient({ datasourceUrl: url });
let org: string, other: string, hrId: string, managerId: string, mine: string, theirs: string, outsider: string, leaveType: string, dept: string;
const perms = (...p: string[]) => new Set(p);
const as = (id: string, p: string[], organizationId = org): StaffCaller => ({ id, name: "x", organizationId, permissions: perms(...p), isSuperAdmin: false });
const HR = ["hr.view", "hr.manage", "attendance.view_all", "leave.approve", "circulars.send", "assets.custody", "onboarding.approve"];

beforeAll(async () => {
  await db.$executeRawUnsafe('TRUNCATE "Notification","CircularRecipient","Circular","AssetAssignment","Asset","OnboardingRequest","TimesheetCorrection","ExpenseVoucher","SiteVisitRequest","EmployeeRequest","BreakRecord","AttendanceRecord","LeaveRequest","LeaveType","EmployeeProfile","Department","CompanyProfile","PublicHoliday","WorkingCalendar","Task","Project","User","Organization" CASCADE');
  org = (await db.organization.create({ data: { name: "Phone Org" } })).id;
  other = (await db.organization.create({ data: { name: "Other Org" } })).id;
  await db.companyProfile.create({ data: { organizationId: org, isDefault: true, legalName: "Phone Org", timezone: "Asia/Karachi" } });
  dept = (await db.department.create({ data: { organizationId: org, name: "Design" } })).id;
  const mk = async (name: string, o = org, extra: Record<string, unknown> = {}) => {
    const u = await db.user.create({ data: { organizationId: o, name, email: `${name.toLowerCase()}@ph.test`, passwordHash: "x", userType: "EMPLOYEE", phone: `+92300000${name.length}${name.charCodeAt(0)}`, ...extra } });
    await db.employeeProfile.create({ data: { organizationId: o, userId: u.id, employeeNo: `E-${name}`, designation: `${name} role` } });
    return u.id;
  };
  hrId = await mk("Aqsa");
  managerId = await mk("Manager");
  mine = await mk("Mine", org, { managerId: undefined, departmentId: dept });
  await db.user.update({ where: { id: mine }, data: { managerId } });
  theirs = await mk("Theirs");
  outsider = await mk("Outsider", other);
  leaveType = (await db.leaveType.create({ data: { organizationId: org, name: "Annual", daysPerYear: 20, paid: true } })).id;
});
afterAll(async () => { await db.$disconnect(); });

describe("which sections the app offers", () => {
  it("HR gets the HR section, a manager My team, everyone else neither", () => {
    expect(staffSections(perms(...HR))).toEqual(["hr"]);
    expect(staffSections(perms("leave.approve"))).toEqual(["team"]);
    expect(staffSections(perms("self.leave", "tasks.edit"))).toEqual([]);
    expect(isApprover(perms("leave.approve"))).toBe(true);
    expect(isApprover(perms("self.leave", "tasks.edit"))).toBe(false);
  });
});

describe("approvals from the phone", () => {
  it("lists every waiting row and says which can be decided on the phone", async () => {
    for (const userId of [mine, theirs]) await db.leaveRequest.create({ data: { userId, leaveTypeId: leaveType, startDate: "2026-12-10", endDate: "2026-12-10", days: 1, status: "PENDING" } });
    const a = await staffApprovals(db, as(hrId, HR));
    const leave = a.groups.find((g) => g.key === "leave")!;
    expect(leave.count).toBe(2);
    expect(leave.rows).toHaveLength(2);
    expect(leave.onPhone).toBe(true);
    const m = await staffApprovals(db, as(managerId, ["leave.approve"]));
    expect(m.groups.find((g) => g.key === "leave")!.rows.map((r) => r.who)).toEqual(["Mine"]);
  });

  it("a manager decides their own report's leave, the person is told, and someone else's is refused", async () => {
    const r = await db.leaveRequest.findFirstOrThrow({ where: { userId: mine, status: "PENDING" } });
    const t = await db.leaveRequest.findFirstOrThrow({ where: { userId: theirs, status: "PENDING" } });
    await expect(decideOnPhone(db, as(managerId, ["leave.approve"]), { kind: "leave", id: t.id, decision: "approve" })).rejects.toThrow("manager or HR");
    const done = await decideOnPhone(db, as(managerId, ["leave.approve"]), { kind: "leave", id: r.id, decision: "approve" });
    expect(done.audit.action).toBe("leave.approve");
    expect((await db.leaveRequest.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("APPROVED");
    expect(await db.notification.count({ where: { userId: mine, kind: "leave.decision" } })).toBe(1);
  });

  it("refuses without the permission, and for kinds decided only on the website", async () => {
    const t = await db.leaveRequest.findFirstOrThrow({ where: { userId: theirs, status: "PENDING" } });
    await expect(decideOnPhone(db, as(mine, ["self.leave"]), { kind: "leave", id: t.id, decision: "approve" })).rejects.toBeInstanceOf(MobileStaffError);
    await expect(decideOnPhone(db, as(hrId, [...HR, "expenses.approve"]), { kind: "vouchers", id: "x", decision: "approve" })).rejects.toThrow("website");
    await expect(decideOnPhone(db, as(hrId, HR), { kind: "leave", id: t.id, decision: "review" })).rejects.toThrow("approve or reject");
  });

  it("never decides another organisation's request", async () => {
    const theirType = await db.leaveType.create({ data: { organizationId: other, name: "Annual", daysPerYear: 20, paid: true } });
    const x = await db.leaveRequest.create({ data: { userId: outsider, leaveTypeId: theirType.id, startDate: "2026-12-10", endDate: "2026-12-10", days: 1, status: "PENDING" } });
    await expect(decideOnPhone(db, as(hrId, HR), { kind: "leave", id: x.id, decision: "approve" })).rejects.toThrow("not found");
    expect((await db.leaveRequest.findUniqueOrThrow({ where: { id: x.id } })).status).toBe("PENDING");
  });

  it("HR takes up, then declines an employee request with a reason; a decline without one is refused", async () => {
    const r = await db.employeeRequest.create({ data: { organizationId: org, userId: theirs, type: "SALARY_CERTIFICATE", subject: "For the bank", body: "Please" } });
    await decideOnPhone(db, as(hrId, HR), { kind: "requests", id: r.id, decision: "review" });
    expect((await db.employeeRequest.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("IN_REVIEW");
    await expect(decideOnPhone(db, as(hrId, HR), { kind: "requests", id: r.id, decision: "reject" })).rejects.toThrow("reason");
    await decideOnPhone(db, as(hrId, HR), { kind: "requests", id: r.id, decision: "reject", note: "Ask again after probation" });
    expect((await db.employeeRequest.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("DECLINED");
    expect(await db.notification.count({ where: { userId: theirs, kind: "request.decision" } })).toBe(2);
  });

  it("an off-site day needs a reason to reject", async () => {
    const v = await db.siteVisitRequest.create({ data: { organizationId: org, userId: theirs, kind: "FIELD_WORK", startDate: "2026-12-11", endDate: "2026-12-11", purpose: "Market visit" } });
    await expect(decideOnPhone(db, as(hrId, HR), { kind: "visits", id: v.id, decision: "reject" })).rejects.toThrow("why");
    expect(staffMessage(new MobileStaffError("x"))).toBe("x");
    expect(staffMessage(new Error("db down"))).toBeNull();
  });
});

describe("HR board and My team", () => {
  it("HR sees everyone in the organisation grouped by today's state; a manager only their reports", async () => {
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
    await db.attendanceRecord.create({ data: { userId: mine, workDate: today, clockIn: new Date() } });
    const p = await db.project.create({ data: { organizationId: org, number: "P1", name: "Site", status: "ACTIVE", managerId } });
    await db.task.create({ data: { projectId: p.id, title: "Old", assigneeId: mine, dueDate: new Date("2026-01-01") } });
    await db.task.create({ data: { projectId: p.id, title: "New", assigneeId: mine } });
    const b = await hrToday(db, as(hrId, HR));
    const everyone = b.groups.flatMap((g) => g.people);
    expect(everyone.map((p) => p.name).sort()).toEqual(["Aqsa", "Manager", "Mine", "Theirs"]);
    const m = everyone.find((p) => p.id === mine)!;
    expect(m.stillIn).toBe(true);
    expect(m.openTasks).toBe(2);
    expect(m.overdueTasks).toBe(1);
    const t = await myTeam(db, as(managerId, ["leave.approve"]));
    expect(t.size).toBe(1);
    expect(t.groups.flatMap((g) => g.people).map((p) => p.name)).toEqual(["Mine"]);
    await expect(hrToday(db, as(managerId, ["leave.approve"]))).rejects.toBeInstanceOf(MobileStaffError);
    expect((await myTeam(db, as(theirs, ["leave.approve"]))).size).toBe(0);
  });
});

describe("directory and a person's page", () => {
  it("searches staff of this organisation only, with contact numbers and no identity details", async () => {
    const all = await hrPeople(db, as(hrId, HR), {});
    expect(all.total).toBe(4);
    expect(all.people.map((p) => p.name)).not.toContain("Outsider");
    expect(Object.keys(all.people[0])).not.toContain("cnic");
    expect((await hrPeople(db, as(hrId, HR), { q: "mine" })).people.map((p) => p.name)).toEqual(["Mine"]);
    expect(all.people.find((p) => p.name === "Mine")?.department).toBe("Design");
    await expect(hrPeople(db, as(mine, ["self.leave"]), {})).rejects.toBeInstanceOf(MobileStaffError);
  });

  it("a person's page shows attendance only with attendance.view_all, items only with assets.custody, and never another organisation's person", async () => {
    const full = await hrPerson(db, as(hrId, HR), mine);
    expect(full.manager).toBe("Manager");
    expect(full.attendance).not.toBeNull();
    expect(full.items).not.toBeNull();
    const viewOnly = await hrPerson(db, as(managerId, ["hr.view"]), mine);
    expect(viewOnly.attendance).toBeNull();
    expect(viewOnly.items).toBeNull();
    await expect(hrPerson(db, as(hrId, HR), outsider)).rejects.toThrow("not found");
  });

  it("issues an item and takes it back, telling the employee each time", async () => {
    const item = await db.asset.create({ data: { organizationId: org, number: "IT-1", name: "Laptop", purchaseDate: "2026-01-01", cost: 0, currency: "PKR", usefulLifeMonths: 36, inBooks: false } });
    await expect(issueFromPhone(db, as(managerId, ["hr.view"]), { assetId: item.id, userId: mine })).rejects.toBeInstanceOf(MobileStaffError);
    await issueFromPhone(db, as(hrId, HR), { assetId: item.id, userId: mine });
    expect((await hrPerson(db, as(hrId, HR), mine)).items?.held.map((i) => i.number)).toEqual(["IT-1"]);
    await returnFromPhone(db, as(hrId, HR), { assetId: item.id, condition: "GOOD" });
    expect((await db.asset.findUniqueOrThrow({ where: { id: item.id } })).assignedToId).toBeNull();
    expect(await db.notification.count({ where: { userId: mine, kind: { in: ["asset.issued", "asset.returned"] } } })).toBe(2);
  });
});

describe("circulars from the phone", () => {
  it("sends to a department or everyone, lists read counts, and needs circulars.send", async () => {
    const r = await sendFromPhone(db, as(hrId, HR), { kind: "GENERAL", title: "Design meeting", body: "At 3 PM", departmentIds: [dept] });
    expect(r.message).toContain("1 person");
    await db.circularRecipient.updateMany({ where: { circularId: r.id }, data: { ackAt: new Date() } });
    const list = await hrCirculars(db, as(hrId, HR));
    expect(list.sent[0]).toMatchObject({ title: "Design meeting", recipients: 1, read: 1, to: "Design" });
    expect((await hrCircular(db, as(hrId, HR), r.id)).acknowledged).toBe(1);
    const all = await sendFromPhone(db, as(hrId, HR), { kind: "URGENT", title: "Office closed", body: "Rain", departmentIds: [] });
    expect(all.message).toContain("4 people");
    await expect(sendFromPhone(db, as(managerId, ["leave.approve"]), { kind: "GENERAL", title: "x", body: "y" })).rejects.toBeInstanceOf(MobileStaffError);
    await expect(hrCircular(db, as(outsider, HR, other), r.id)).rejects.toThrow("not found");
  });
});
