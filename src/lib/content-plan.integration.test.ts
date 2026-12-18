import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { transition } from "./content";
import { clientProgress, importPlan, sendToClient, setPostedUrl, type PlanRow } from "./content-plan";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://hifi:hifi_local_dev@localhost:54329/hifi_one_test";
const db = new PrismaClient({ datasourceUrl: url });
let org: string, asad: string, huzaifa: string, pm: string, clientUser: string, client: string, other: string;

const row = (n: number, over: Partial<PlanRow> = {}): PlanRow => ({
  line: n + 1, ref: `2027-01-${String(10 + n).padStart(2, "0")}#${n}`, plannedDate: `2027-01-${String(10 + n).padStart(2, "0")}`, plannedTime: "21:00", postType: "REEL",
  title: `Post ${n}`, copy: `Caption ${n}`, brief: "Idea: test", sampleUrl: null, dueDate: "2027-01-03", ...over,
});
const addFile = (ownerId: string) => db.storedFile.create({ data: { organizationId: org, ownerType: "CONTENT", ownerId, filename: "reel.mp4", contentType: "video/mp4", size: 10, sha256: "x", storageKey: `k-${ownerId}-${Math.random()}`, uploadedById: huzaifa } });

beforeAll(async () => {
  await db.$executeRawUnsafe('TRUNCATE "StoredFile","Notification","Task","Project","ContentEvent","ContentVersion","ContentItem","Client","User","Organization" CASCADE');
  org = (await db.organization.create({ data: { name: "Plan Org" } })).id;
  const mk = (e: string, extra: object = {}) => db.user.create({ data: { organizationId: org, email: e, name: e, passwordHash: "x", ...extra } }).then((u) => u.id);
  asad = await mk("asad@p.test"); huzaifa = await mk("huzaifa@p.test"); pm = await mk("pm@p.test");
  client = (await db.client.create({ data: { organizationId: org, name: "HB Test", projectManagerId: pm } })).id;
  other = (await db.client.create({ data: { organizationId: org, name: "Other" } })).id;
  clientUser = await mk("owner@client.test", { userType: "CLIENT", clientId: client });
  await db.project.create({ data: { organizationId: org, number: "PRJ-1", name: "HB Test retainer", clientId: client, managerId: pm } });
});
afterAll(async () => { await db.$disconnect(); });

describe("importing a plan", () => {
  it("adds drafts with due dates and tasks, tells the maker once, and skips rows already imported", async () => {
    const rows = [row(1), row(2, { dueDate: null, sampleUrl: "https://drive.google.com/x" })];
    const r = await importPlan(db, { organizationId: org, clientId: client, assignedToId: huzaifa, createdById: asad, platforms: ["FACEBOOK", "INSTAGRAM"], rows });
    expect(r).toEqual({ created: 2, skipped: 0, errors: [] });
    const items = await db.contentItem.findMany({ where: { clientId: client }, orderBy: { plannedDate: "asc" } });
    expect(items[0]).toMatchObject({ status: "DRAFT", dueDate: "2027-01-03", importRef: rows[0].ref, assignedToId: huzaifa, platforms: ["FACEBOOK", "INSTAGRAM"] });
    expect(items[1].sampleUrl).toBe("https://drive.google.com/x");
    const tasks = await db.task.findMany({ where: { assigneeId: huzaifa } });
    expect(tasks).toHaveLength(2);
    expect(tasks.find((t) => t.title.includes("Post 1"))!.dueDate!.toISOString().slice(0, 10)).toBe("2027-01-03");
    const notes = await db.notification.findMany({ where: { userId: huzaifa } });
    expect(notes).toHaveLength(1); // one summary, not one per post
    expect(notes[0].title).toMatch(/2 posts/);

    const again = await importPlan(db, { organizationId: org, clientId: client, assignedToId: huzaifa, createdById: asad, platforms: ["FACEBOOK"], rows: [...rows, row(3)] });
    expect(again).toMatchObject({ created: 1, skipped: 2 });
  });

  it("reports bad rows without stopping, and refuses a client from another organization", async () => {
    const r = await importPlan(db, { organizationId: org, clientId: client, assignedToId: null, createdById: asad, platforms: ["FACEBOOK"], rows: [row(5, { dueDate: "someday" }), row(6)] });
    expect(r.created).toBe(1);
    expect(r.errors[0].message).toMatch(/due date/);
    await expect(importPlan(db, { organizationId: "elsewhere", clientId: client, assignedToId: null, createdById: asad, platforms: ["FACEBOOK"], rows: [row(7)] })).rejects.toThrow(/client/);
  });
});

describe("Send to Client in one click", () => {
  it("is only for the client's project manager, only once the file is on the post", async () => {
    const item = (await db.contentItem.findFirst({ where: { clientId: client, title: "Post 1" } }))!;
    await expect(sendToClient(db, { organizationId: org, id: item.id, actorId: huzaifa })).rejects.toThrow(/project manager/);
    await expect(sendToClient(db, { organizationId: org, id: item.id, actorId: pm })).rejects.toThrow(/file/);
    await addFile(item.id);
    const sent = await sendToClient(db, { organizationId: org, id: item.id, actorId: pm });
    expect(sent.status).toBe("CLIENT_REVIEW");
    const events = await db.contentEvent.findMany({ where: { itemId: item.id }, orderBy: { createdAt: "asc" } });
    expect(events.map((e) => e.toStatus)).toEqual(["DRAFT", "INTERNAL_REVIEW", "CLIENT_REVIEW"]);
    expect(await db.notification.count({ where: { userId: clientUser, kind: "content.review" } })).toBe(1);
    await expect(sendToClient(db, { organizationId: org, id: item.id, actorId: pm })).rejects.toThrow(/already/);
  });

  it("refuses a post of our own (no client) and a post from another organization", async () => {
    const own = await db.contentItem.create({ data: { organizationId: org, platform: "FACEBOOK", platforms: ["FACEBOOK"], title: "Own", copy: "x", createdById: asad } });
    await expect(sendToClient(db, { organizationId: org, id: own.id, actorId: pm })).rejects.toThrow(/client's post/);
    await expect(sendToClient(db, { organizationId: "elsewhere", id: own.id, actorId: pm })).rejects.toThrow(/not found/);
  });
});

describe("the client's progress view and the posted link", () => {
  it("lists every post of this client with its stage and no captions, and nothing of other clients", async () => {
    await db.contentItem.create({ data: { organizationId: org, clientId: other, platform: "FACEBOOK", platforms: ["FACEBOOK"], title: "Other client's post", copy: "secret", createdById: asad } });
    const list = await clientProgress(db, client);
    expect(list.some((i) => i.title === "Other client's post")).toBe(false);
    expect(list.find((i) => i.title === "Post 1")!.stage).toBe("WITH_CLIENT");
    expect(list.find((i) => i.title === "Post 2")!.stage).toBe("PLANNED");
    expect(JSON.stringify(list)).not.toContain("Caption");
  });

  it("saves the live link only once the post is published, and shows it to the client", async () => {
    const item = (await db.contentItem.findFirst({ where: { clientId: client, title: "Post 1" } }))!;
    await expect(setPostedUrl(db, { organizationId: org, id: item.id, url: "https://instagram.com/p/1" })).rejects.toThrow(/published/);
    await transition(db, { organizationId: org, id: item.id, actor: { id: clientUser, type: "CLIENT", clientId: client }, to: "APPROVED" });
    await transition(db, { organizationId: org, id: item.id, actor: { id: huzaifa, type: "STAFF" }, to: "SCHEDULED" });
    await transition(db, { organizationId: org, id: item.id, actor: { id: huzaifa, type: "STAFF" }, to: "PUBLISHED" });
    await expect(setPostedUrl(db, { organizationId: org, id: item.id, url: "ftp://x" })).rejects.toThrow(/https/);
    await expect(setPostedUrl(db, { organizationId: "elsewhere", id: item.id, url: "https://instagram.com/p/1" })).rejects.toThrow(/not found/);
    await setPostedUrl(db, { organizationId: org, id: item.id, url: "https://instagram.com/p/1" });
    const mine = (await clientProgress(db, client)).find((i) => i.id === item.id)!;
    expect(mine).toMatchObject({ stage: "POSTED", links: [{ label: "View post", url: "https://instagram.com/p/1" }] });
  });
});
