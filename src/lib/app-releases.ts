// Mobile app releases: the Android app file (APK) the website offers for download.
// A person with app.publish uploads a new version from Settings -> Mobile app. The browser sends the file in ordered pieces
// (each under the web server's 16 MB request limit, so no server setting changes), appended to one file on the server's disk.
// Rules:
//  - a piece must arrive in order; a repeated piece is acknowledged without writing it twice;
//  - the finished file must be exactly the announced size and look like an Android app (a zip that holds AndroidManifest.xml);
//  - the first finished version becomes the one the website offers; later ones are offered once someone makes them current;
//  - exactly one finished version per organization is current, and the current one cannot be deleted;
//  - nothing is faked: with no finished version the website says the app is not published yet.
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import type { AppRelease, PrismaClient } from "@prisma/client";

export class AppReleaseError extends Error {}
type Db = PrismaClient;

export const MAX_CHUNK_BYTES = 8 * 1024 * 1024;
export const MAX_APP_BYTES = 300 * 1024 * 1024;
export const MAX_NOTES = 2000;
export const PLATFORM = "ANDROID";
const VERSION = /^\d{1,3}(\.\d{1,3}){1,3}$/;

export const releasesRoot = () => path.resolve(process.env.STORAGE_DIR ?? path.resolve(process.cwd(), ".data", "files"), "app-releases");
const idOk = (id: string) => /^[a-z0-9]{20,40}$/.test(id);
export const releasePath = (id: string, root = releasesRoot()) => {
  if (!idOk(id)) throw new AppReleaseError("Version not found.");
  return path.join(root, `${id}.apk`);
};

// The file name people get: hifi-one-0.2.0.apk
export const downloadName = (version: string) => `hifi-one-${version}.apk`;

export async function startRelease(db: Db, p: { organizationId: string; userId: string; version: string; notes: string; size: number }) {
  const version = p.version.trim().replace(/^v/i, "");
  if (!VERSION.test(version)) throw new AppReleaseError("Enter the version as numbers with dots, for example 0.2.0.");
  const notes = p.notes.trim();
  if (notes.length > MAX_NOTES) throw new AppReleaseError(`Keep "What's new" under ${MAX_NOTES} characters.`);
  if (!Number.isInteger(p.size) || p.size <= 0) throw new AppReleaseError("Choose the app file to upload.");
  if (p.size > MAX_APP_BYTES) throw new AppReleaseError("The app file is larger than 300 MB.");
  const taken = await db.appRelease.findFirst({ where: { organizationId: p.organizationId, platform: PLATFORM, version, status: "READY" } });
  if (taken) throw new AppReleaseError(`Version ${version} is already uploaded. Raise the version number for a new build.`);
  // A version left half-uploaded (closed tab) is replaced by the new attempt
  const stale = await db.appRelease.findMany({ where: { organizationId: p.organizationId, platform: PLATFORM, version, status: "UPLOADING" } });
  for (const s of stale) await removeFile(s.id);
  if (stale.length) await db.appRelease.deleteMany({ where: { id: { in: stale.map((s) => s.id) } } });
  return db.appRelease.create({ data: { organizationId: p.organizationId, platform: PLATFORM, version, notes, expectedSize: p.size, uploadedById: p.userId } });
}

export async function addPiece(db: Db, p: { organizationId: string; releaseId: string; userId: string; seq: number; bytes: Buffer; root?: string }) {
  if (!Number.isInteger(p.seq) || p.seq < 0) throw new AppReleaseError("Bad piece number.");
  if (p.bytes.length === 0 || p.bytes.length > MAX_CHUNK_BYTES) throw new AppReleaseError("Bad piece size.");
  const r = await db.appRelease.findFirst({ where: { id: p.releaseId, organizationId: p.organizationId, uploadedById: p.userId } });
  if (!r) throw new AppReleaseError("Version not found.");
  if (r.status !== "UPLOADING") throw new AppReleaseError("This upload is already finished.");
  if (p.seq < r.chunks) return { chunks: r.chunks, size: r.size, duplicate: true };
  if (p.seq > r.chunks) throw new AppReleaseError(`Piece ${r.chunks} is missing.`);
  if (r.size + p.bytes.length > r.expectedSize) throw new AppReleaseError("The file is larger than announced. Start the upload again.");
  const file = releasePath(r.id, p.root);
  await fsp.mkdir(path.dirname(file), { recursive: true });
  // Claim the piece number first so two uploads of the same piece cannot both append
  const claimed = await db.appRelease.updateMany({ where: { id: r.id, chunks: p.seq, status: "UPLOADING" }, data: { chunks: { increment: 1 }, size: { increment: p.bytes.length } } });
  if (claimed.count === 0) return { chunks: r.chunks, size: r.size, duplicate: true };
  await fsp.appendFile(file, p.bytes);
  return { chunks: p.seq + 1, size: r.size + p.bytes.length, duplicate: false };
}

// An APK is a zip file that holds AndroidManifest.xml. The name of every entry is in the zip's central directory near the end.
export async function looksLikeApk(file: string): Promise<boolean> {
  const fh = await fsp.open(file, "r");
  try {
    const { size } = await fh.stat();
    if (size < 100) return false;
    const head = Buffer.alloc(4);
    await fh.read(head, 0, 4, 0);
    if (head.readUInt32LE(0) !== 0x04034b50) return false;
    const tailLen = Math.min(size, 4 * 1024 * 1024);
    const tail = Buffer.alloc(tailLen);
    await fh.read(tail, 0, tailLen, size - tailLen);
    return tail.includes("AndroidManifest.xml");
  } finally {
    await fh.close();
  }
}

const sha256Of = (file: string) => new Promise<string>((resolve, reject) => {
  const h = crypto.createHash("sha256");
  fs.createReadStream(file).on("data", (d) => h.update(d)).on("error", reject).on("end", () => resolve(h.digest("hex")));
});

// Close an upload: check the size and that it is an Android app, record its checksum. The first finished version goes live.
export async function finishRelease(db: Db, p: { organizationId: string; releaseId: string; userId: string; root?: string }) {
  const r = await db.appRelease.findFirst({ where: { id: p.releaseId, organizationId: p.organizationId, uploadedById: p.userId } });
  if (!r) throw new AppReleaseError("Version not found.");
  if (r.status === "READY") return r;
  if (r.status !== "UPLOADING") throw new AppReleaseError("This upload failed. Start it again.");
  const file = releasePath(r.id, p.root);
  const fail = async (m: string): Promise<never> => {
    await db.appRelease.update({ where: { id: r.id }, data: { status: "FAILED" } });
    await removeFile(r.id, p.root);
    throw new AppReleaseError(m);
  };
  if (r.size !== r.expectedSize) return fail("The upload is incomplete. Start it again.");
  if (!(await looksLikeApk(file))) return fail("That file is not an Android app (.apk). Choose the APK file the build produced.");
  const sha256 = await sha256Of(file);
  const anyCurrent = await db.appRelease.count({ where: { organizationId: p.organizationId, platform: r.platform, isCurrent: true } });
  return db.appRelease.update({ where: { id: r.id }, data: { status: "READY", sha256, ...(anyCurrent === 0 ? { isCurrent: true, publishedAt: new Date() } : {}) } });
}

// Offer this version on the website (and switch back to an older one the same way).
export async function makeCurrent(db: Db, p: { organizationId: string; releaseId: string }) {
  const r = await db.appRelease.findFirst({ where: { id: p.releaseId, organizationId: p.organizationId } });
  if (!r) throw new AppReleaseError("Version not found.");
  if (r.status !== "READY") throw new AppReleaseError("Only a finished upload can be offered for download.");
  if (r.isCurrent) return r;
  const [, updated] = await db.$transaction([
    db.appRelease.updateMany({ where: { organizationId: p.organizationId, platform: r.platform, isCurrent: true }, data: { isCurrent: false } }),
    db.appRelease.update({ where: { id: r.id }, data: { isCurrent: true, publishedAt: new Date() } }),
  ]);
  return updated;
}

export async function updateNotes(db: Db, p: { organizationId: string; releaseId: string; notes: string }) {
  const notes = p.notes.trim();
  if (notes.length > MAX_NOTES) throw new AppReleaseError(`Keep "What's new" under ${MAX_NOTES} characters.`);
  const n = await db.appRelease.updateMany({ where: { id: p.releaseId, organizationId: p.organizationId }, data: { notes } });
  if (n.count === 0) throw new AppReleaseError("Version not found.");
}

export async function deleteRelease(db: Db, p: { organizationId: string; releaseId: string; root?: string }) {
  const r = await db.appRelease.findFirst({ where: { id: p.releaseId, organizationId: p.organizationId } });
  if (!r) throw new AppReleaseError("Version not found.");
  if (r.isCurrent) throw new AppReleaseError("This is the version the website offers. Make another version current first.");
  await db.appRelease.delete({ where: { id: r.id } });
  await removeFile(r.id, p.root);
  return r;
}

async function removeFile(id: string, root?: string) {
  await fsp.rm(releasePath(id, root), { force: true });
}

export const listReleases = (db: Db, organizationId: string) =>
  db.appRelease.findMany({ where: { organizationId, platform: PLATFORM, status: { in: ["READY", "UPLOADING"] } }, orderBy: { createdAt: "desc" }, take: 50 });

export const currentRelease = (db: Db, organizationId: string) =>
  db.appRelease.findFirst({ where: { organizationId, platform: PLATFORM, isCurrent: true, status: "READY" } });

// The file of the current release, if it is really on disk.
export async function currentReleaseFile(db: Db, organizationId: string, root?: string): Promise<{ release: AppRelease; file: string } | null> {
  const r = await currentRelease(db, organizationId);
  if (!r) return null;
  const file = releasePath(r.id, root);
  try {
    const st = await fsp.stat(file);
    if (!st.isFile() || st.size !== r.size) return null;
  } catch {
    return null;
  }
  return { release: r, file };
}

export const countDownload = (db: Db, releaseId: string) => db.appRelease.update({ where: { id: releaseId }, data: { downloads: { increment: 1 } } }).catch(() => null);

export const sizeMb = (bytes: number) => Math.round((bytes / 1048576) * 10) / 10;
