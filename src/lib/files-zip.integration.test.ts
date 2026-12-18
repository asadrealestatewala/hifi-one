// "Download all" against hifi_one_test: the zip holds every file of the record, follows the record's read rule, and has a ceiling.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { unzipSync } from "fflate";
import { PrismaClient } from "@prisma/client";
import { FileError, deleteFile, saveFile } from "./files";
import { zipOwnerFiles } from "./files-zip";
import { MemoryStorage } from "./storage";
import type { FileActor } from "./file-access";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://hifi:hifi_local_dev@localhost:54329/hifi_one_test";
const db = new PrismaClient({ datasourceUrl: url });
const storage = new MemoryStorage();

const png = (n: number) => Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(40, n)]);
const pdf = (n: number) => Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(40, n)]);
let org: string;
let acme: string;
let post: string;
let empty: string;

const actor = (over: Partial<FileActor> & { perms?: string[] }): FileActor => ({
  id: "u", organizationId: org, userType: "EMPLOYEE", clientId: null, vendorId: null, permissions: new Set(over.perms ?? []), ...over,
});
const staff = () => actor({ id: "designer", perms: ["content.manage", "content.view", "projects.view_all"] });

beforeAll(async () => {
  await db.$executeRawUnsafe('TRUNCATE "StoredFile","ContentItem","Client","Organization" CASCADE');
  org = (await db.organization.create({ data: { name: "Zip Org" } })).id;
  acme = (await db.client.create({ data: { organizationId: org, name: "Acme" } })).id;
  const mk = (title: string) => db.contentItem.create({ data: { organizationId: org, clientId: acme, platform: "INSTAGRAM", title, copy: "c", status: "DRAFT", createdById: "author" } });
  post = (await mk("Carousel")).id;
  empty = (await mk("Nothing yet")).id;
});
afterAll(async () => {
  await db.$disconnect();
});

describe("download all", () => {
  it("puts every file of the record in one zip, keeping same-named files apart and leaving removed ones out", async () => {
    await saveFile(db, storage, { actor: staff(), ownerType: "CONTENT", ownerId: post, name: "slide.png", bytes: png(1) });
    await saveFile(db, storage, { actor: staff(), ownerType: "CONTENT", ownerId: post, name: "slide.png", bytes: png(2) });
    await saveFile(db, storage, { actor: staff(), ownerType: "CONTENT", ownerId: post, name: "brief.pdf", bytes: pdf(3) });
    const gone = await saveFile(db, storage, { actor: staff(), ownerType: "CONTENT", ownerId: post, name: "old.pdf", bytes: pdf(4) });
    await deleteFile(db, staff(), gone.id);
    const { count, bytes } = await zipOwnerFiles(db, storage, staff(), "CONTENT", post);
    expect(count).toBe(3);
    const out = unzipSync(bytes);
    expect(Object.keys(out).sort()).toEqual(["brief.pdf", "slide (2).png", "slide.png"]);
    expect(Buffer.from(out["slide.png"]).equals(png(1))).toBe(true);
    expect(Buffer.from(out["slide (2).png"]).equals(png(2))).toBe(true);
    expect(Buffer.from(out["brief.pdf"]).equals(pdf(3))).toBe(true);
  });

  it("is refused to anyone who may not read the record (a client on a draft, staff without access)", async () => {
    await expect(zipOwnerFiles(db, storage, actor({ id: "c1", userType: "CLIENT", clientId: acme }), "CONTENT", post)).rejects.toThrow(/No files/);
    await expect(zipOwnerFiles(db, storage, actor({ id: "nobody" }), "CONTENT", post)).rejects.toBeInstanceOf(FileError);
    await expect(zipOwnerFiles(db, storage, actor({ id: "other-org", organizationId: "someone-else", perms: ["content.view", "projects.view_all"] }), "CONTENT", post)).rejects.toThrow(/No files/);
  });

  it("says so when there is nothing to zip, and refuses more than the ceiling", async () => {
    await expect(zipOwnerFiles(db, storage, staff(), "CONTENT", empty)).rejects.toThrow(/No files/);
    await expect(zipOwnerFiles(db, storage, staff(), "CONTENT", post, 100)).rejects.toThrow(/more than the .* MB a single download can hold/);
  });
});
