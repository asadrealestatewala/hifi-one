import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { MailError, setTransportForTests, type Outgoing } from "./mailer";
import { addMember, createMailbox } from "./mailboxes";
import { mailConversation, mailHome, phoneMark, phoneSend } from "./mobile-mail";
import { isClientRef, oncePerClientRef, pruneReceipts, RECEIPT_DAYS } from "./mobile-outbox";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://hifi:hifi_local_dev@localhost:54329/hifi_one_test";
const db = new PrismaClient({ datasourceUrl: url });
let org: string;
let sara: { id: string; organizationId: string; name: string }, omar: typeof sara, reader: typeof sara;
let box: string;
const sent: Outgoing[] = [];
let seq = 0;
const ok = () => setTransportForTests({ async send(m) { sent.push(m); return { messageId: `re_phone_${++seq}` }; }, async verify() {} });
const person = async (name: string, email: string) => {
  const u = await db.user.create({ data: { organizationId: org, name, email, passwordHash: "x" } });
  return { id: u.id, organizationId: org, name };
};

beforeAll(async () => {
  await db.$executeRawUnsafe('TRUNCATE "MobileReceipt","MailMessage","MailThread","MailboxMember","Mailbox","Notification","User","Organization" CASCADE');
  org = (await db.organization.create({ data: { name: "Phone Mail Org" } })).id;
  sara = await person("Sara", "sara@p.test");
  omar = await person("Omar", "omar@p.test");
  reader = await person("Reader", "reader@p.test");
  box = (await createMailbox(db, { organizationId: org, actorId: sara.id, kind: "SHARED", localPart: "sales", displayName: "Sales", domain: "hifi.test" })).id;
  await addMember(db, { organizationId: org, mailboxId: box, userId: sara.id, canSend: true });
  await addMember(db, { organizationId: org, mailboxId: box, userId: reader.id, canSend: false });
});
afterEach(() => { setTransportForTests(null); sent.length = 0; });
afterAll(async () => { await db.$disconnect(); });

describe("mail on the phone", () => {
  it("sends once per Outbox id, even when the phone sends the same email again", async () => {
    ok();
    const first = await phoneSend(db, sara, { clientRef: "ref-abc-001", mailboxId: box, to: "buyer@client.test", subject: "Proposal", text: "Hello" });
    const again = await phoneSend(db, sara, { clientRef: "ref-abc-001", mailboxId: box, to: "buyer@client.test", subject: "Proposal", text: "Hello" });
    expect(first.repeat).toBe(false);
    expect(again).toMatchObject({ repeat: true, id: first.id, threadId: first.threadId });
    expect(sent).toHaveLength(1);
    expect(await db.mailMessage.count({ where: { mailboxId: box } })).toBe(1);
  });

  it("lists the member's mailboxes and conversations, and opening one marks it read", async () => {
    const t = await db.mailThread.findFirstOrThrow({ where: { mailboxId: box } });
    await db.mailThread.update({ where: { id: t.id }, data: { unread: 2 } });
    const home = await mailHome(db, sara, null, "sent");
    expect(home.mailboxes).toEqual([expect.objectContaining({ id: box, canSend: true, unread: 1 })]);
    expect(home.threads.map((x) => x.id)).toEqual([t.id]);
    const conv = await mailConversation(db, sara, t.id);
    expect(conv?.messages).toHaveLength(1);
    expect(conv?.canSend).toBe(true);
    expect((await db.mailThread.findUniqueOrThrow({ where: { id: t.id } })).unread).toBe(0);
  });

  it("never shows a mailbox or conversation to someone who is not a member", async () => {
    const t = await db.mailThread.findFirstOrThrow({ where: { mailboxId: box } });
    expect((await mailHome(db, omar)).mailboxes).toEqual([]);
    expect(await mailConversation(db, omar, t.id)).toBeNull();
    await expect(phoneMark(db, omar, t.id, "archive")).rejects.toThrow(MailError);
  });

  it("refuses sending for a member without send rights, and frees the Outbox id so a corrected send can go", async () => {
    ok();
    await expect(phoneSend(db, reader, { clientRef: "ref-reader-1", mailboxId: box, to: "x@client.test", subject: "Hi", text: "x" })).rejects.toThrow(MailError);
    expect(await db.mobileReceipt.count({ where: { userId: reader.id } })).toBe(0);
    await expect(phoneSend(db, sara, { clientRef: "ref-sara-empty", mailboxId: box, to: "x@client.test", subject: "", text: "x" })).rejects.toThrow(MailError);
    const fixed = await phoneSend(db, sara, { clientRef: "ref-sara-empty", mailboxId: box, to: "x@client.test", subject: "Now with subject", text: "x" });
    expect(fixed.repeat).toBe(false);
  });

  it("archives and brings back a conversation for members", async () => {
    const t = await db.mailThread.findFirstOrThrow({ where: { mailboxId: box } });
    await phoneMark(db, sara, t.id, "archive");
    expect((await mailHome(db, sara, box, "archived")).threads.map((x) => x.id)).toContain(t.id);
    await phoneMark(db, sara, t.id, "unarchive");
    await expect(phoneMark(db, sara, t.id, "delete")).rejects.toThrow(MailError);
  });
});

describe("Outbox receipts", () => {
  it("accept only well-formed ids", () => {
    expect(isClientRef("mj2k1-abc123")).toBe(true);
    for (const bad of ["", "abc", "has space here", "x".repeat(65), 12345678, null]) expect(isClientRef(bad)).toBe(false);
  });
  it("are kept per person: the same id from two people acts twice", async () => {
    let runs = 0;
    await oncePerClientRef(db, { userId: sara.id, clientRef: "shared-ref-1", kind: "t" }, async () => ++runs, () => null);
    await oncePerClientRef(db, { userId: omar.id, clientRef: "shared-ref-1", kind: "t" }, async () => ++runs, () => null);
    expect(runs).toBe(2);
  });
  it("are forgotten after the retention period", async () => {
    const old = new Date(Date.now() - (RECEIPT_DAYS + 1) * 86_400_000);
    await db.mobileReceipt.create({ data: { userId: sara.id, clientRef: "old-ref-1", kind: "t", createdAt: old } });
    const r = await pruneReceipts(db);
    expect(r.count).toBe(1);
    expect(await db.mobileReceipt.count({ where: { clientRef: "old-ref-1" } })).toBe(0);
  });
});
