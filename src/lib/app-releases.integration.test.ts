import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { AppReleaseError, addPiece, currentReleaseFile, deleteRelease, finishRelease, listReleases, looksLikeApk, makeCurrent, releasePath, startRelease, updateNotes } from "./app-releases";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://hifi:hifi_local_dev@localhost:54329/hifi_one_test";
const db = new PrismaClient({ datasourceUrl: url });
let org: string, other: string, owner: string, colleague: string, root: string;

// A tiny file shaped like an APK: zip local-file header, an AndroidManifest.xml entry name, and filler.
const fakeApk = (n = 300) => Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("AndroidManifest.xml"), Buffer.alloc(n, 7)]);

async function upload(version: string, bytes: Buffer, pieces = 2) {
  const r = await startRelease(db, { organizationId: org, userId: owner, version, notes: "Faster sign-in", size: bytes.length });
  const step = Math.ceil(bytes.length / pieces);
  for (let i = 0; i < pieces; i++) await addPiece(db, { organizationId: org, releaseId: r.id, userId: owner, seq: i, bytes: bytes.subarray(i * step, (i + 1) * step), root });
  return finishRelease(db, { organizationId: org, releaseId: r.id, userId: owner, root });
}

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "apk-"));
  await db.$executeRawUnsafe('TRUNCATE "AppRelease","User","Organization" CASCADE');
  org = (await db.organization.create({ data: { name: "App Org" } })).id;
  other = (await db.organization.create({ data: { name: "Other" } })).id;
  owner = (await db.user.create({ data: { organizationId: org, email: "o@a.test", name: "Owner", passwordHash: "x" } })).id;
  colleague = (await db.user.create({ data: { organizationId: org, email: "c@a.test", name: "Colleague", passwordHash: "x" } })).id;
});
afterAll(async () => { await db.$disconnect(); await fs.rm(root, { recursive: true, force: true }); });

describe("starting an upload", () => {
  it("checks the version, the notes and the size", async () => {
    await expect(startRelease(db, { organizationId: org, userId: owner, version: "latest", notes: "", size: 10 })).rejects.toThrow(/numbers with dots/);
    await expect(startRelease(db, { organizationId: org, userId: owner, version: "1.0.0", notes: "x".repeat(2001), size: 10 })).rejects.toThrow(/under 2000/);
    await expect(startRelease(db, { organizationId: org, userId: owner, version: "1.0.0", notes: "", size: 0 })).rejects.toThrow(/Choose/);
    await expect(startRelease(db, { organizationId: org, userId: owner, version: "1.0.0", notes: "", size: 400 * 1024 * 1024 })).rejects.toThrow(/300 MB/);
    const r = await startRelease(db, { organizationId: org, userId: owner, version: "v0.0.9", notes: "", size: 10 });
    expect(r.version).toBe("0.0.9");
    await db.appRelease.delete({ where: { id: r.id } });
  });
});

describe("uploading in pieces", () => {
  it("appends in order, ignores a repeated piece, refuses gaps, oversize and other people", async () => {
    const bytes = fakeApk();
    const r = await startRelease(db, { organizationId: org, userId: owner, version: "0.1.0", notes: "", size: bytes.length });
    const a = bytes.subarray(0, 100), b = bytes.subarray(100);
    await expect(addPiece(db, { organizationId: org, releaseId: r.id, userId: colleague, seq: 0, bytes: a, root })).rejects.toThrow(/not found/);
    await expect(addPiece(db, { organizationId: other, releaseId: r.id, userId: owner, seq: 0, bytes: a, root })).rejects.toThrow(/not found/);
    await expect(addPiece(db, { organizationId: org, releaseId: r.id, userId: owner, seq: 1, bytes: a, root })).rejects.toThrow(/Piece 0 is missing/);
    expect((await addPiece(db, { organizationId: org, releaseId: r.id, userId: owner, seq: 0, bytes: a, root })).duplicate).toBe(false);
    expect((await addPiece(db, { organizationId: org, releaseId: r.id, userId: owner, seq: 0, bytes: a, root })).duplicate).toBe(true);
    await expect(addPiece(db, { organizationId: org, releaseId: r.id, userId: owner, seq: 1, bytes: Buffer.concat([b, Buffer.from("extra")]), root })).rejects.toThrow(/larger than announced/);
    await addPiece(db, { organizationId: org, releaseId: r.id, userId: owner, seq: 1, bytes: b, root });
    expect(await fs.readFile(releasePath(r.id, root))).toEqual(bytes);
    const done = await finishRelease(db, { organizationId: org, releaseId: r.id, userId: owner, root });
    expect(done.status).toBe("READY");
    expect(done.sha256).toMatch(/^[0-9a-f]{64}$/);
    // The first finished version goes live by itself
    expect(done.isCurrent).toBe(true);
    await expect(addPiece(db, { organizationId: org, releaseId: r.id, userId: owner, seq: 2, bytes: a, root })).rejects.toThrow(/already finished/);
  });

  it("refuses an incomplete file and a file that is not an Android app, and removes it", async () => {
    const r = await startRelease(db, { organizationId: org, userId: owner, version: "0.1.1", notes: "", size: 500 });
    await addPiece(db, { organizationId: org, releaseId: r.id, userId: owner, seq: 0, bytes: fakeApk(10), root });
    await expect(finishRelease(db, { organizationId: org, releaseId: r.id, userId: owner, root })).rejects.toThrow(/incomplete/);
    expect((await db.appRelease.findUnique({ where: { id: r.id } }))?.status).toBe("FAILED");

    const pdf = Buffer.concat([Buffer.from("%PDF-1.7"), Buffer.alloc(300, 1)]);
    const s = await startRelease(db, { organizationId: org, userId: owner, version: "0.1.2", notes: "", size: pdf.length });
    await addPiece(db, { organizationId: org, releaseId: s.id, userId: owner, seq: 0, bytes: pdf, root });
    await expect(finishRelease(db, { organizationId: org, releaseId: s.id, userId: owner, root })).rejects.toThrow(/not an Android app/);
    await expect(fs.stat(releasePath(s.id, root))).rejects.toThrow();
  });

  it("will not take the same version twice, and replaces a half-finished attempt", async () => {
    await expect(startRelease(db, { organizationId: org, userId: owner, version: "0.1.0", notes: "", size: 10 })).rejects.toThrow(/already uploaded/);
    const half = await startRelease(db, { organizationId: org, userId: owner, version: "0.3.0", notes: "", size: 10 });
    const again = await startRelease(db, { organizationId: org, userId: owner, version: "0.3.0", notes: "", size: 10 });
    expect(await db.appRelease.findUnique({ where: { id: half.id } })).toBeNull();
    await db.appRelease.delete({ where: { id: again.id } });
  });
});

describe("choosing the version the website offers", () => {
  it("keeps exactly one current version, switches back, and never deletes the current one", async () => {
    const first = await db.appRelease.findFirstOrThrow({ where: { organizationId: org, version: "0.1.0" } });
    const second = await upload("0.2.0", fakeApk(1000), 3);
    expect(second.isCurrent).toBe(false); // waits until someone offers it
    expect((await currentReleaseFile(db, org, root))?.release.id).toBe(first.id);

    await makeCurrent(db, { organizationId: org, releaseId: second.id });
    expect(await db.appRelease.count({ where: { organizationId: org, isCurrent: true } })).toBe(1);
    expect((await currentReleaseFile(db, org, root))?.release.version).toBe("0.2.0");
    await expect(deleteRelease(db, { organizationId: org, releaseId: second.id, root })).rejects.toThrow(/Make another version current/);

    await makeCurrent(db, { organizationId: org, releaseId: first.id });
    expect((await currentReleaseFile(db, org, root))?.release.version).toBe("0.1.0");
    await deleteRelease(db, { organizationId: org, releaseId: second.id, root });
    await expect(fs.stat(releasePath(second.id, root))).rejects.toThrow();
    expect((await listReleases(db, org)).map((r) => r.version)).toEqual(["0.1.0"]);
  });

  it("will not offer an unfinished upload, and keeps other companies apart", async () => {
    const half = await startRelease(db, { organizationId: org, userId: owner, version: "0.4.0", notes: "", size: 10 });
    await expect(makeCurrent(db, { organizationId: org, releaseId: half.id })).rejects.toThrow(/finished upload/);
    const first = await db.appRelease.findFirstOrThrow({ where: { organizationId: org, version: "0.1.0" } });
    await expect(makeCurrent(db, { organizationId: other, releaseId: first.id })).rejects.toThrow(AppReleaseError);
    await expect(deleteRelease(db, { organizationId: other, releaseId: half.id, root })).rejects.toThrow(/not found/);
    await expect(updateNotes(db, { organizationId: other, releaseId: first.id, notes: "x" })).rejects.toThrow(/not found/);
    expect(await currentReleaseFile(db, other, root)).toBeNull();
  });

  it("offers nothing when the current file is missing from the disk", async () => {
    const first = await db.appRelease.findFirstOrThrow({ where: { organizationId: org, version: "0.1.0" } });
    const file = releasePath(first.id, root);
    const keep = await fs.readFile(file);
    await fs.rm(file);
    expect(await currentReleaseFile(db, org, root)).toBeNull();
    await fs.writeFile(file, keep);
    expect(await looksLikeApk(file)).toBe(true);
  });
});
