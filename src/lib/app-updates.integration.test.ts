import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { strToU8, zipSync } from "fflate";
import { AppUpdateError, answerPhone, deleteUpdate, goLive, publishUpdate, readPackage, rollBackToInstalled, signingKey, updateAsset, type Manifest } from "./app-updates";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://hifi:hifi_local_dev@localhost:54329/hifi_one_test";
const db = new PrismaClient({ datasourceUrl: url });
let org: string, other: string, owner: string, root: string;
const ORIGIN = "https://hifimarketing.co";

// A package shaped like `expo export --platform android` plus app-update.json.
function pack(version: string, opts: { runtime?: string; bundle?: string; skip?: string } = {}) {
  const files: Record<string, Uint8Array> = {
    "metadata.json": strToU8(JSON.stringify({ version: 0, bundler: "metro", fileMetadata: { android: { bundle: "_expo/static/js/android/index-abc.hbc", assets: [{ path: "assets/1f2e", ext: "png" }, { path: "assets/1f2e", ext: "png" }] } } })),
    "app-update.json": strToU8(JSON.stringify({ runtimeVersion: opts.runtime ?? "1", appVersion: version, expoConfig: { name: "Hifi One", slug: "hifi-one" } })),
    "_expo/static/js/android/index-abc.hbc": strToU8(opts.bundle ?? `bundle ${version}`),
    "assets/1f2e": new Uint8Array([137, 80, 78, 71, 1, 2, 3]),
  };
  if (opts.skip) delete files[opts.skip];
  return zipSync(files);
}
const phone = (over: Partial<Parameters<typeof answerPhone>[2]> = {}) => ({ platform: "android", runtimeVersion: "1", protocolVersion: "1", currentUpdateId: "embedded-1", embeddedUpdateId: "embedded-1", ...over });
// the signed JSON part of a multipart answer, and its signature header
function part(body: string) {
  const m = /expo-signature: sig="([^"]+)", keyid="main"\r\n\r\n([\s\S]*?)\r\n--/.exec(body);
  if (!m) throw new Error("no signed part");
  return { sig: m[1], json: m[2] };
}

beforeAll(async () => {
  root = await fsp.mkdtemp(path.join(os.tmpdir(), "ota-"));
  await db.$executeRawUnsafe('TRUNCATE "AppUpdate","User","Organization" CASCADE');
  org = (await db.organization.create({ data: { name: "App Org" } })).id;
  other = (await db.organization.create({ data: { name: "Other" } })).id;
  owner = (await db.user.create({ data: { organizationId: org, email: "o@u.test", name: "Owner", passwordHash: "x" } })).id;
});
afterAll(async () => { await db.$disconnect(); await fsp.rm(root, { recursive: true, force: true }); });

describe("the signing key", () => {
  it("is made once, kept private, and its certificate is for code signing", () => {
    const a = signingKey(root);
    const b = signingKey(root);
    expect(b.certificatePem).toBe(a.certificatePem);
    expect(fs.statSync(path.join(root, "signing", "key.pem")).mode & 0o077).toBe(0);
    const cert = new crypto.X509Certificate(a.certificatePem);
    expect(cert.keyUsage).toContain("1.3.6.1.5.5.7.3.3"); // codeSigning
  });
});

describe("reading a package", () => {
  it("refuses what is not a proper package", () => {
    expect(() => readPackage(new Uint8Array())).toThrow(AppUpdateError);
    expect(() => readPackage(strToU8("not a zip"))).toThrow(/not a zip/);
    expect(() => readPackage(pack("0.4.1", { skip: "app-update.json" }))).toThrow(/app-update.json/);
    expect(() => readPackage(pack("0.4.1", { skip: "_expo/static/js/android/index-abc.hbc" }))).toThrow(/no Android bundle/);
    expect(() => readPackage(pack("latest"))).toThrow(/app version/);
    expect(() => readPackage(pack("0.4.1", { runtime: "../x y" }))).toThrow(/runtime/);
  });
});

describe("publishing and serving", () => {
  it("keeps an upload off phones until it is sent, then serves it signed, once", async () => {
    const u = await publishUpdate(db, { organizationId: org, userId: owner, zip: pack("0.4.1"), notes: "New HR board", origin: ORIGIN, root });
    expect(u.isLive).toBe(false);
    expect(await answerPhone(db, org, phone())).toEqual({ status: 204 });

    await goLive(db, { organizationId: org, updateId: u.id });
    const a = await answerPhone(db, org, phone(), "b0undary");
    expect(a.status).toBe(200);
    if (a.status !== 200) return;
    expect(a.contentType).toBe("multipart/mixed; boundary=b0undary");
    const { sig, json } = part(a.body);
    const cert = new crypto.X509Certificate(signingKey(root).certificatePem);
    expect(crypto.createVerify("RSA-SHA256").update(json).verify(cert.publicKey, sig, "base64")).toBe(true);
    const m = JSON.parse(json) as Manifest;
    expect(m.id).toBe(u.id);
    expect(m.runtimeVersion).toBe("1");
    expect(m.assets).toHaveLength(1); // the same image listed twice is sent once
    expect(m.launchAsset.url).toBe(`${ORIGIN}/api/app-updates/assets/${u.id}/${m.launchAsset.key}`);
    expect(m.launchAsset.hash).toBe(crypto.createHash("sha256").update("bundle 0.4.1").digest("base64url"));
    expect((m.extra.expoClient as { version: string }).version).toBe("0.4.1");

    const file = await updateAsset(db, u.id, m.launchAsset.key, root);
    expect(file && fs.readFileSync(file.file, "utf8")).toBe("bundle 0.4.1");
    expect(await updateAsset(db, u.id, "0".repeat(32), root)).toBeNull();
    expect(await updateAsset(db, u.id, "../../signing/key.pem", root)).toBeNull();

    // a phone already on it, another runtime, another organisation: nothing new
    expect(await answerPhone(db, org, phone({ currentUpdateId: u.id }))).toEqual({ status: 204 });
    expect(await answerPhone(db, org, phone({ runtimeVersion: "2" }))).toEqual({ status: 204 });
    expect(await answerPhone(db, other, phone())).toEqual({ status: 204 });
    expect(await answerPhone(db, org, phone({ platform: "ios" }))).toMatchObject({ status: 400 });
    expect(await answerPhone(db, org, phone({ protocolVersion: "0" }))).toMatchObject({ status: 400 });
  });

  it("keeps exactly one live entry, and refuses another organisation's update", async () => {
    const v2 = await publishUpdate(db, { organizationId: org, userId: owner, zip: pack("0.4.2"), notes: "", origin: ORIGIN, root });
    await expect(goLive(db, { organizationId: other, updateId: v2.id })).rejects.toThrow(/not found/);
    await expect(deleteUpdate(db, { organizationId: other, updateId: v2.id, root })).rejects.toThrow(/not found/);
    await goLive(db, { organizationId: org, updateId: v2.id });
    expect(await db.appUpdate.count({ where: { organizationId: org, isLive: true } })).toBe(1);
    await expect(deleteUpdate(db, { organizationId: org, updateId: v2.id, root })).rejects.toThrow(/on phones now/);
  });

  it("goes back to the installed version with a signed directive", async () => {
    const r = await rollBackToInstalled(db, { organizationId: org, userId: owner, runtimeVersion: "1", root });
    expect(r.kind).toBe("ROLLBACK");
    const a = await answerPhone(db, org, phone({ currentUpdateId: "some-update" }));
    expect(a.status).toBe(200);
    if (a.status !== 200) return;
    expect(a.body).toContain('name="directive"');
    expect(JSON.parse(part(a.body).json).type).toBe("rollBackToEmbedded");
    // a phone already on the installed screens is left alone
    expect(await answerPhone(db, org, phone())).toEqual({ status: 204 });
    await expect(rollBackToInstalled(db, { organizationId: other, userId: owner, runtimeVersion: "1", root })).rejects.toThrow(/No update is live/);
  });

  it("removes an update that is not live, with its files", async () => {
    const u = await publishUpdate(db, { organizationId: org, userId: owner, zip: pack("0.4.3"), notes: "", origin: ORIGIN, root });
    await deleteUpdate(db, { organizationId: org, updateId: u.id, root });
    expect(fs.existsSync(path.join(root, u.id))).toBe(false);
    await expect(publishUpdate(db, { organizationId: org, userId: owner, zip: pack("0.4.4"), notes: "", origin: "", root })).rejects.toThrow(/APP_URL/);
  });
});
