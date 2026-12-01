// Over-the-air updates of the mobile app: new screens reach phones without anyone installing a new app file.
// The app (expo-updates) asks GET /api/app-updates when it opens, downloads the live update in the background and uses it from
// the next start. Only the JavaScript bundle and its images change this way; a new native capability still needs a new APK,
// which is why each update is tied to a runtimeVersion (the native layer it was built for).
//
// Rules:
//  - a person with app.publish uploads an update package (zip of `expo export` plus app-update.json) in Settings -> Mobile app;
//  - nothing reaches phones until someone presses "Send to phones"; exactly one entry is live per runtime version;
//  - every manifest and directive is signed with the server's own key (RSA-SHA256). The app holds the matching certificate and
//    refuses anything unsigned or signed by another key. The key is made on the server the first time it is needed and never
//    leaves it (STORAGE_DIR/app-updates/signing); losing it means phones need a new app file to trust a new key;
//  - "Go back to the installed version" publishes a signed rollBackToEmbedded directive, for a bad update.
// Protocol: https://docs.expo.dev/technical-specs/expo-updates-1/ (version 1, multipart responses, 204 for nothing new).
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import type { AppUpdate, PrismaClient } from "@prisma/client";

type Db = PrismaClient;
export class AppUpdateError extends Error {}

export const MAX_PACKAGE_BYTES = 12 * 1024 * 1024; // one request, under the web server's 16 MB limit
const MAX_UNPACKED_BYTES = 80 * 1024 * 1024;
const MAX_ASSETS = 500;
export const KEY_ID = "main";
const RUNTIME = /^[0-9A-Za-z._-]{1,40}$/;
const VERSION = /^\d{1,3}(\.\d{1,3}){1,3}$/;

export const updatesRoot = () => path.resolve(process.env.STORAGE_DIR ?? path.resolve(process.cwd(), ".data", "files"), "app-updates");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KEY = /^[0-9a-f]{32}$/;
export const assetFile = (updateId: string, key: string, root = updatesRoot()) => {
  if (!UUID.test(updateId) || !KEY.test(key)) throw new AppUpdateError("Not found.");
  return path.join(root, updateId, key);
};

// ---------- signing key ----------

export type SigningKey = { privateKeyPem: string; certificatePem: string };

// The key pair and a self-signed code-signing certificate, made once with openssl. Two first requests at the same moment both
// make a pair in their own folder; the first to rename wins and the other uses the winner's.
export function signingKey(root = updatesRoot()): SigningKey {
  const dir = path.join(root, "signing");
  const read = (): SigningKey => ({ privateKeyPem: fs.readFileSync(path.join(dir, "key.pem"), "utf8"), certificatePem: fs.readFileSync(path.join(dir, "certificate.pem"), "utf8") });
  if (fs.existsSync(path.join(dir, "certificate.pem"))) return read();
  fs.mkdirSync(root, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(root, ".signing-"));
  try {
    execFileSync("openssl", [
      "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-sha256", "-days", "3650",
      "-subj", "/CN=Hifi One app updates/O=Hifi Marketing and Technologies",
      "-addext", "keyUsage=critical,digitalSignature", "-addext", "extendedKeyUsage=critical,codeSigning",
      "-keyout", path.join(tmp, "key.pem"), "-out", path.join(tmp, "certificate.pem"),
    ], { stdio: "ignore", timeout: 30_000 });
    fs.chmodSync(path.join(tmp, "key.pem"), 0o600);
    try { fs.renameSync(tmp, dir); } catch { /* another request made it first */ }
  } catch (e) {
    if (!fs.existsSync(path.join(dir, "certificate.pem"))) throw new AppUpdateError(`Could not create the update signing key (${e instanceof Error ? e.message : "openssl failed"}).`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return read();
}

export const sign = (body: string, key: SigningKey) => crypto.createSign("RSA-SHA256").update(body, "utf8").sign(key.privateKeyPem, "base64");
export const signatureHeader = (signature: string) => `sig="${signature}", keyid="${KEY_ID}"`;

// ---------- publishing ----------

const sha256url = (b: Uint8Array) => crypto.createHash("sha256").update(b).digest("base64url");
const md5 = (b: Uint8Array) => crypto.createHash("md5").update(b).digest("hex");
const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", ttf: "font/ttf", otf: "font/otf", json: "application/json", mp3: "audio/mpeg", wav: "audio/wav", mp4: "video/mp4" };

type ManifestAsset = { hash: string; key: string; contentType: string; fileExtension: string; url: string };
export type Manifest = { id: string; createdAt: string; runtimeVersion: string; launchAsset: ManifestAsset; assets: ManifestAsset[]; metadata: Record<string, string>; extra: Record<string, unknown> };

// Reads an update package: metadata.json from `expo export --platform android`, and app-update.json written by
// scripts/pack-app-update.mjs ({ runtimeVersion, appVersion, expoConfig }). Only files the metadata names are taken.
export function readPackage(zip: Uint8Array) {
  if (zip.byteLength === 0) throw new AppUpdateError("Choose the update package (.zip) to upload.");
  if (zip.byteLength > MAX_PACKAGE_BYTES) throw new AppUpdateError("The update package is larger than 12 MB.");
  let files: Record<string, Uint8Array>;
  // sizes are checked from the zip's own directory before anything is unpacked, so a crafted zip cannot fill memory
  let declared = 0;
  try { files = unzipSync(zip, { filter: (f) => { declared += f.originalSize; return declared <= MAX_UNPACKED_BYTES; } }); } catch { throw new AppUpdateError("That file is not a zip package. Make it with scripts/pack-app-update.mjs."); }
  const unpacked = Object.values(files).reduce((s, f) => s + f.byteLength, 0);
  if (declared > MAX_UNPACKED_BYTES || unpacked > MAX_UNPACKED_BYTES) throw new AppUpdateError("The update package unpacks to more than 80 MB.");
  const json = (name: string) => {
    const f = files[name];
    if (!f) throw new AppUpdateError(`The package has no ${name}. Make it with scripts/pack-app-update.mjs.`);
    try { return JSON.parse(strFromU8(f)) as Record<string, unknown>; } catch { throw new AppUpdateError(`${name} in the package is not valid.`); }
  };
  const meta = json("metadata.json") as { fileMetadata?: { android?: { bundle?: string; assets?: { path?: string; ext?: string }[] } } };
  const info = json("app-update.json") as { runtimeVersion?: unknown; appVersion?: unknown; expoConfig?: unknown };
  const runtimeVersion = String(info.runtimeVersion ?? "");
  if (!RUNTIME.test(runtimeVersion)) throw new AppUpdateError("The package does not say which app runtime it is for.");
  const appVersion = String(info.appVersion ?? "");
  if (!VERSION.test(appVersion)) throw new AppUpdateError("The package does not carry the app version.");
  const android = meta.fileMetadata?.android;
  const bundle = android?.bundle ? files[android.bundle] : undefined;
  if (!android?.bundle || !bundle) throw new AppUpdateError("The package has no Android bundle. Export it with --platform android.");
  const list = android.assets ?? [];
  if (list.length > MAX_ASSETS) throw new AppUpdateError("The package has too many files.");
  const assets = list.map((a) => {
    const bytes = a.path ? files[a.path] : undefined;
    if (!bytes) throw new AppUpdateError(`The package is missing ${a.path ?? "a file"}.`);
    const ext = String(a.ext ?? "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10);
    return { bytes, ext };
  });
  const expoConfig = info.expoConfig && typeof info.expoConfig === "object" ? (info.expoConfig as Record<string, unknown>) : {};
  return { runtimeVersion, appVersion, bundle, assets, expoConfig };
}

// Stores an uploaded package and its signed manifest. It is not sent to phones until someone makes it live.
export async function publishUpdate(db: Db, p: { organizationId: string; userId: string; zip: Uint8Array; notes: string; origin: string; root?: string }) {
  const notes = p.notes.trim();
  if (notes.length > 2000) throw new AppUpdateError(`Keep "What's new" under 2000 characters.`);
  if (!/^https?:\/\/[^/]+$/.test(p.origin)) throw new AppUpdateError("The website address (APP_URL) is not set, so phones would not find the files.");
  const pkg = readPackage(p.zip);
  const root = p.root ?? updatesRoot();
  const key = signingKey(root);
  const id = crypto.randomUUID();
  const dir = path.join(root, id);
  await fsp.mkdir(dir, { recursive: true });
  const url = (k: string) => `${p.origin}/api/app-updates/assets/${id}/${k}`;
  const write = async (bytes: Uint8Array, ext: string, contentType: string): Promise<ManifestAsset> => {
    const k = md5(bytes);
    await fsp.writeFile(path.join(dir, k), bytes);
    return { hash: sha256url(bytes), key: k, contentType, fileExtension: `.${ext}`, url: url(k) };
  };
  try {
    const launchAsset = await write(pkg.bundle, "bundle", "application/javascript");
    const assets: ManifestAsset[] = [];
    const seen = new Set<string>([launchAsset.key]);
    for (const a of pkg.assets) {
      const m = await write(a.bytes, a.ext || "bin", TYPES[a.ext] ?? "application/octet-stream");
      if (!seen.has(m.key)) { seen.add(m.key); assets.push(m); }
    }
    const manifest: Manifest = { id, createdAt: new Date().toISOString(), runtimeVersion: pkg.runtimeVersion, launchAsset, assets, metadata: {}, extra: { expoClient: { ...pkg.expoConfig, version: pkg.appVersion } } };
    const body = JSON.stringify(manifest);
    const size = pkg.bundle.byteLength + pkg.assets.reduce((s, a) => s + a.bytes.byteLength, 0);
    return await db.appUpdate.create({ data: { id, organizationId: p.organizationId, runtimeVersion: pkg.runtimeVersion, appVersion: pkg.appVersion, notes, body, signature: sign(body, key), size, createdById: p.userId } });
  } catch (e) {
    await fsp.rm(dir, { recursive: true, force: true });
    throw e;
  }
}

// Sends an update to phones: it becomes the only live entry for its runtime version.
export async function goLive(db: Db, p: { organizationId: string; updateId: string }) {
  const u = await db.appUpdate.findFirst({ where: { id: p.updateId, organizationId: p.organizationId, kind: "UPDATE" } });
  if (!u) throw new AppUpdateError("Update not found.");
  if (u.isLive) return u;
  return db.$transaction(async (tx) => {
    await tx.appUpdate.updateMany({ where: { organizationId: u.organizationId, platform: u.platform, runtimeVersion: u.runtimeVersion, isLive: true }, data: { isLive: false } });
    return tx.appUpdate.update({ where: { id: u.id }, data: { isLive: true, liveAt: new Date() } });
  });
}

// Tells phones on this runtime to drop any downloaded update and use the screens inside the installed app.
export async function rollBackToInstalled(db: Db, p: { organizationId: string; userId: string; runtimeVersion: string; root?: string }) {
  if (!RUNTIME.test(p.runtimeVersion)) throw new AppUpdateError("Choose the app runtime to roll back.");
  const live = await db.appUpdate.findFirst({ where: { organizationId: p.organizationId, platform: "ANDROID", runtimeVersion: p.runtimeVersion, isLive: true } });
  if (!live) throw new AppUpdateError("No update is live for these phones, so they already use the installed version.");
  if (live.kind === "ROLLBACK") return live;
  const body = JSON.stringify({ type: "rollBackToEmbedded", parameters: { commitTime: new Date().toISOString() } });
  const signature = sign(body, signingKey(p.root));
  return db.$transaction(async (tx) => {
    await tx.appUpdate.updateMany({ where: { organizationId: p.organizationId, platform: "ANDROID", runtimeVersion: p.runtimeVersion, isLive: true }, data: { isLive: false } });
    return tx.appUpdate.create({ data: { id: crypto.randomUUID(), organizationId: p.organizationId, runtimeVersion: p.runtimeVersion, kind: "ROLLBACK", notes: "Back to the version inside the installed app", body, signature, createdById: p.userId, isLive: true, liveAt: new Date() } });
  });
}

// Removes an update that is not live, with its files.
export async function deleteUpdate(db: Db, p: { organizationId: string; updateId: string; root?: string }) {
  const u = await db.appUpdate.findFirst({ where: { id: p.updateId, organizationId: p.organizationId } });
  if (!u) throw new AppUpdateError("Update not found.");
  if (u.isLive) throw new AppUpdateError("This one is on phones now. Send another update, or go back to the installed version, first.");
  await db.appUpdate.delete({ where: { id: u.id } });
  if (UUID.test(u.id)) await fsp.rm(path.join(p.root ?? updatesRoot(), u.id), { recursive: true, force: true });
  return u;
}

export const listUpdates = (db: Db, organizationId: string) => db.appUpdate.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 30 });

// ---------- serving ----------

export type UpdateRequest = { platform: string | null; runtimeVersion: string | null; protocolVersion: string | null; currentUpdateId: string | null; embeddedUpdateId: string | null };
export type UpdateAnswer = { status: 204 } | { status: 400; error: string } | { status: 200; contentType: string; body: string };

// What a phone gets: nothing new (204), the live manifest, or the roll-back directive, each signed.
export async function answerPhone(db: Db, organizationId: string | null, r: UpdateRequest, boundary = crypto.randomBytes(12).toString("hex")): Promise<UpdateAnswer> {
  if (r.platform !== "android") return { status: 400, error: "Only Android is supported." };
  if (!r.runtimeVersion || !RUNTIME.test(r.runtimeVersion)) return { status: 400, error: "Missing runtime version." };
  if (r.protocolVersion !== "1") return { status: 400, error: "This app is too old for automatic updates." };
  if (!organizationId) return { status: 204 };
  const live: AppUpdate | null = await db.appUpdate.findFirst({ where: { organizationId, platform: "ANDROID", runtimeVersion: r.runtimeVersion, isLive: true } });
  if (!live) return { status: 204 };
  if (live.kind === "UPDATE" && r.currentUpdateId === live.id) return { status: 204 };
  // already on the installed version: nothing to roll back
  if (live.kind === "ROLLBACK" && (!r.currentUpdateId || r.currentUpdateId === r.embeddedUpdateId)) return { status: 204 };
  const name = live.kind === "ROLLBACK" ? "directive" : "manifest";
  const parts = [
    `--${boundary}\r\ncontent-disposition: form-data; name="${name}"\r\ncontent-type: application/json; charset=utf-8\r\nexpo-signature: ${signatureHeader(live.signature)}\r\n\r\n${live.body}\r\n`,
    ...(name === "manifest" ? [`--${boundary}\r\ncontent-disposition: form-data; name="extensions"\r\ncontent-type: application/json\r\n\r\n${JSON.stringify({ assetRequestHeaders: {} })}\r\n`] : []),
    `--${boundary}--\r\n`,
  ];
  return { status: 200, contentType: `multipart/mixed; boundary=${boundary}`, body: parts.join("") };
}

// A file of a stored update, with the content type its manifest gave it. Only files the manifest names are served.
export async function updateAsset(db: Db, updateId: string, key: string, root?: string): Promise<{ file: string; contentType: string } | null> {
  if (!UUID.test(updateId) || !KEY.test(key)) return null;
  const u = await db.appUpdate.findUnique({ where: { id: updateId } });
  if (!u || u.kind !== "UPDATE") return null;
  const m = JSON.parse(u.body) as Manifest;
  const a = [m.launchAsset, ...m.assets].find((x) => x.key === key);
  if (!a) return null;
  const file = assetFile(updateId, key, root);
  return fs.existsSync(file) ? { file, contentType: a.contentType } : null;
}

// The newest runtime versions phones report or updates were made for, for the Settings screen.
export const sizeMb = (bytes: number) => Math.round((bytes / 1048576) * 10) / 10;
