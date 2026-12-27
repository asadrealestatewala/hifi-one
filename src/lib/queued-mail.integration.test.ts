import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { setTransportForTests, type Outgoing } from "./mailer";
import { MAX_ATTEMPTS, runQueuedEmails } from "./queued-mail";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://hifi:hifi_local_dev@localhost:54329/hifi_one_test";
const db = new PrismaClient({ datasourceUrl: url });
let org: string, mailbox: string;
const sent: Outgoing[] = [];

beforeEach(async () => {
  await db.$executeRawUnsafe('TRUNCATE "QueuedEmail","EmailMessage","MailMessage","MailThread","MailboxMember","Mailbox","Organization" CASCADE');
  org = (await db.organization.create({ data: { name: "Queue Org" } })).id;
  mailbox = (await db.mailbox.create({ data: { organizationId: org, address: "hello@hifi.test", displayName: "Hifi", kind: "SHARED" } })).id;
});
afterEach(() => { setTransportForTests(null); sent.length = 0; });
afterAll(async () => { await db.$disconnect(); });

const ok = () => setTransportForTests({ async send(m) { sent.push(m); return { messageId: `<id-${sent.length}@test>` }; }, async verify() {} });
const queue = (over: Partial<{ notifyAddress: string; sendAfter: Date; dedupeKey: string }> = {}) => db.queuedEmail.create({
  data: { organizationId: org, mailboxId: mailbox, toAddress: "lead@client.test", fromName: "Shagufta Munir", subject: "Your demo", text: "Dear lead", dedupeKey: "k1", ...over },
});

describe("queued one-off emails", () => {
  it("sends once from the mailbox with the given sender name, keeps a Sent copy and tells the notice address", async () => {
    ok();
    const q = await queue({ notifyAddress: "owner@hifi.test" });
    const r = await runQueuedEmails(db);
    expect(r).toEqual([{ id: q.id, status: "SENT" }]);
    expect(sent[0].to).toBe("lead@client.test");
    expect(sent[0].from).toBe("Shagufta Munir <hello@hifi.test>");
    expect(sent[0].subject).toBe("Your demo");
    expect(sent[1].to).toBe("owner@hifi.test");
    expect(sent[1].subject).toBe("Sent: Your demo");
    expect((await db.queuedEmail.findUniqueOrThrow({ where: { id: q.id } })).status).toBe("SENT");
    expect(await db.mailMessage.count({ where: { mailboxId: mailbox, direction: "OUT", status: "SENT", subject: "Your demo" } })).toBe(1);
    // a second run (or a second server) sends nothing more
    expect(await runQueuedEmails(db)).toEqual([]);
    expect(sent).toHaveLength(2);
  });

  it("skips a row whose email is already in the mailbox's Sent folder", async () => {
    ok();
    await queue({ dedupeKey: "first" });
    await runQueuedEmails(db);
    const again = await queue({ dedupeKey: "second" });
    expect(await runQueuedEmails(db)).toEqual([{ id: again.id, status: "SKIPPED" }]);
    expect(sent).toHaveLength(1);
  });

  it("waits until sendAfter", async () => {
    ok();
    await queue({ sendAfter: new Date(Date.now() + 3_600_000) });
    expect(await runQueuedEmails(db)).toEqual([]);
    expect(sent).toHaveLength(0);
  });

  it("retries a provider failure a limited number of times, then reports it as not sent", async () => {
    setTransportForTests({ async send(m) { if (m.to === "lead@client.test") throw new Error("Resend 500: down"); sent.push(m); return {}; }, async verify() {} });
    const q = await queue({ notifyAddress: "owner@hifi.test" });
    let now = new Date();
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      await runQueuedEmails(db, now);
      now = new Date(now.getTime() + 10 * 60_000);
    }
    const row = await db.queuedEmail.findUniqueOrThrow({ where: { id: q.id } });
    expect(row.status).toBe("FAILED");
    expect(row.attempts).toBe(MAX_ATTEMPTS);
    expect(row.error).toContain("Resend 500");
    expect(sent.map((m) => m.subject)).toEqual(["Not sent: Your demo"]);
    expect(await runQueuedEmails(db, new Date(now.getTime() + 3_600_000))).toEqual([]);
  });

  it("does not claim a row another server is already sending", async () => {
    ok();
    const q = await queue();
    await db.queuedEmail.update({ where: { id: q.id }, data: { status: "SENDING" } });
    expect(await runQueuedEmails(db)).toEqual([]);
    expect(sent).toHaveLength(0);
  });
});
