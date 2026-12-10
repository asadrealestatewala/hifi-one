import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { setMailServerForTests, type MailServer, type ServerActive } from "./mailcow";
import { ensureOnServer, followStaffStatus, provisionStaffMailbox, setMailAppPassword } from "./staff-mail";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://hifi:hifi_local_dev@localhost:54329/hifi_one_test";
const db = new PrismaClient({ datasourceUrl: url });
let org: string, other: string;
let manager: string, sara: string, sara2: string, omar: string, outsider: string;

// A mail server in memory, recording what Hifi One asked of it.
const made = new Map<string, { active: ServerActive; password: string }>();
let refuse = false;
const server: MailServer = {
  async addMailbox(p) { if (refuse) throw new Error("quota exceeded"); made.set(`${p.localPart}@${p.domain}`, { active: 1, password: p.password }); },
  async setActive(a, active) { const m = made.get(a); if (!m) throw new Error("no such mailbox"); m.active = active; },
  async setPassword(a, password) { const m = made.get(a); if (!m) throw new Error("no such mailbox"); m.password = password; },
  async setName() {},
  async exists(a) { return made.has(a); },
};

const emp = async (organizationId: string, name: string, managerId?: string) =>
  (await db.user.create({ data: { organizationId, name, email: `${name.replace(/\s/g, ".").toLowerCase()}.${Math.random().toString(36).slice(2, 6)}@personal.test`, passwordHash: "x", userType: "EMPLOYEE", managerId: managerId ?? null } })).id;

beforeAll(async () => {
  await db.$executeRawUnsafe('TRUNCATE "MailMessage","MailThread","MailboxMember","Mailbox","Notification","EmployeeProfile","User","Organization" CASCADE');
  process.env.MAIL_DOMAIN = "co.test";
  org = (await db.organization.create({ data: { name: "Staff Mail Org" } })).id;
  other = (await db.organization.create({ data: { name: "Other" } })).id;
  manager = await emp(org, "Mona Manager");
  sara = await emp(org, "Sara Khan", manager);
  sara2 = await emp(org, "Sara Khan", manager);
  omar = await emp(org, "Omar Ali");
  outsider = await emp(other, "Out Sider");
  await db.employeeProfile.create({ data: { organizationId: org, userId: sara, employeeNo: "E-0001", designation: "Designer" } });
});
afterEach(() => { setMailServerForTests(undefined); refuse = false; });
afterAll(async () => { delete process.env.MAIL_DOMAIN; await db.$disconnect(); });

describe("employee mailboxes", () => {
  it("works in Hifi One only while no mail server is connected", async () => {
    setMailServerForTests(null);
    const r = await provisionStaffMailbox(db, { organizationId: org, userId: omar, actorId: manager });
    expect(r.mailbox.address).toBe("omar@co.test");
    expect(r.serverStatus).toBeNull();
    expect(made.has("omar@co.test")).toBe(false);
    await expect(ensureOnServer(db, { organizationId: org, mailboxId: r.mailbox.id })).rejects.toThrow(/not configured/);
  });

  it("creates firstname@ with a signature and the same mailbox on the server", async () => {
    setMailServerForTests(server);
    const r = await provisionStaffMailbox(db, { organizationId: org, userId: sara, actorId: manager });
    expect(r.created).toBe(true);
    expect(r.mailbox.address).toBe("sara@co.test");
    expect(r.mailbox.signature).toContain("Designer");
    expect(r.serverStatus).toBe("ACTIVE");
    expect(made.get("sara@co.test")?.active).toBe(1);
    expect(await db.mailboxMember.count({ where: { mailboxId: r.mailbox.id, userId: sara } })).toBe(1);
  });

  it("gives a second person with the same first name firstname.lastname@ and is safe to run again", async () => {
    setMailServerForTests(server);
    const r = await provisionStaffMailbox(db, { organizationId: org, userId: sara2, actorId: manager });
    expect(r.mailbox.address).toBe("sara.khan@co.test");
    const again = await provisionStaffMailbox(db, { organizationId: org, userId: sara2, actorId: manager });
    expect(again.created).toBe(false);
    expect(again.mailbox.id).toBe(r.mailbox.id);
  });

  it("records a server refusal and succeeds on retry", async () => {
    setMailServerForTests(server);
    const mgr = await provisionStaffMailbox(db, { organizationId: org, userId: manager, actorId: manager });
    expect(mgr.mailbox.address).toBe("mona@co.test");
    await db.mailbox.update({ where: { id: mgr.mailbox.id }, data: { serverStatus: null } });
    made.delete("mona@co.test");
    refuse = true;
    const failed = await ensureOnServer(db, { organizationId: org, mailboxId: mgr.mailbox.id });
    expect(failed.serverStatus).toBe("ERROR");
    expect((await db.mailbox.findUnique({ where: { id: mgr.mailbox.id } }))?.serverError).toContain("quota exceeded");
    refuse = false;
    expect((await ensureOnServer(db, { organizationId: org, mailboxId: mgr.mailbox.id })).serverStatus).toBe("ACTIVE");
  });

  it("refuses an employee of another organisation", async () => {
    setMailServerForTests(server);
    await expect(provisionStaffMailbox(db, { organizationId: org, userId: outsider, actorId: manager })).rejects.toThrow(/not found/);
  });
});

describe("mail app password", () => {
  it("lets only the owner set it, with a sound password", async () => {
    setMailServerForTests(server);
    const mb = await db.mailbox.findUniqueOrThrow({ where: { address: "sara@co.test" } });
    const me = { id: sara, organizationId: org };
    await expect(setMailAppPassword(db, { user: { id: manager, organizationId: org }, mailboxId: mb.id, password: "GoodPassword123", confirm: "GoodPassword123" })).rejects.toThrow(/your own mailbox/);
    await expect(setMailAppPassword(db, { user: me, mailboxId: mb.id, password: "short1", confirm: "short1" })).rejects.toThrow(/12 characters/);
    await expect(setMailAppPassword(db, { user: me, mailboxId: mb.id, password: "GoodPassword123", confirm: "GoodPassword124" })).rejects.toThrow(/do not match/);
    await expect(setMailAppPassword(db, { user: me, mailboxId: mb.id, password: "onlylettershere", confirm: "onlylettershere" })).rejects.toThrow(/number/);
    await setMailAppPassword(db, { user: me, mailboxId: mb.id, password: "GoodPassword123", confirm: "GoodPassword123" });
    expect(made.get("sara@co.test")?.password).toBe("GoodPassword123");
  });

  it("is refused for a mailbox that is not on the server", async () => {
    setMailServerForTests(server);
    const mb = await db.mailbox.findUniqueOrThrow({ where: { address: "omar@co.test" } });
    await expect(setMailAppPassword(db, { user: { id: omar, organizationId: org }, mailboxId: mb.id, password: "GoodPassword123", confirm: "GoodPassword123" })).rejects.toThrow(/not on the company mail server/);
  });
});

describe("leaving and returning", () => {
  it("stops sign-in on exit, keeps mail arriving and hands the mailbox to the manager", async () => {
    setMailServerForTests(server);
    const r = await followStaffStatus(db, { organizationId: org, userId: sara, status: "EXITED" });
    expect(r.handedTo).toBe("Mona Manager");
    expect(made.get("sara@co.test")?.active).toBe(2);
    const mb = await db.mailbox.findUniqueOrThrow({ where: { address: "sara@co.test" }, include: { members: true } });
    expect(mb.serverStatus).toBe("RECEIVE_ONLY");
    expect(mb.active).toBe(true);
    expect(mb.members.some((m) => m.userId === manager && m.canSend)).toBe(true);
    expect(await db.notification.count({ where: { userId: manager, kind: "mail" } })).toBe(1);
    await expect(setMailAppPassword(db, { user: { id: sara, organizationId: org }, mailboxId: mb.id, password: "GoodPassword123", confirm: "GoodPassword123" })).rejects.toThrow(/not on the company mail server/);
  });

  it("allows sign-in again when the person returns", async () => {
    setMailServerForTests(server);
    await followStaffStatus(db, { organizationId: org, userId: sara, status: "ACTIVE" });
    expect(made.get("sara@co.test")?.active).toBe(1);
    expect((await db.mailbox.findUniqueOrThrow({ where: { address: "sara@co.test" } })).serverStatus).toBe("ACTIVE");
  });

  it("reports a server failure without losing the status change", async () => {
    setMailServerForTests(server);
    made.delete("sara.khan@co.test");
    const r = await followStaffStatus(db, { organizationId: org, userId: sara2, status: "INACTIVE" });
    expect(r.errors[0]).toContain("no such mailbox");
    expect(r.handedTo).toBeNull();
  });
});
