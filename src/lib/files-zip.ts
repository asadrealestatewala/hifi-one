// "Download all": every file on one record in a single .zip, with the same access rule as one file.
// Free of Next.js imports so it can be tested against the database.
import { zipSync, type Zippable } from "fflate";
import type { PrismaClient } from "@prisma/client";
import { authorizeOwner, type FileActor } from "./file-access";
import { signDownload } from "./files";
import { FileError } from "./file-validation";
import type { StorageProvider } from "./storage";

// A zip is built in memory, so it has a ceiling. 300 MB covers a fortnight of reels and carousels with room to spare.
export const ZIP_MAX_BYTES = 300 * 1024 * 1024;

// Turns a record title into a safe file or folder name ("HB Elan 18 Dec: Story" -> "HB Elan 18 Dec - Story").
export function safeName(s: string, fallback = "files"): string {
  const clean = s.replace(/[\\/:*?"<>|\x00-\x1f]+/g, " - ").replace(/\s+/g, " ").replace(/^[\s.-]+|[\s.-]+$/g, "").slice(0, 80);
  return clean || fallback;
}

// What a "Download all" link is signed for (the signed-link payload is split on dots, so none are used here).
export const zipKey = (ownerType: string, ownerId: string) => `zip~${ownerType}~${ownerId}`;

// The signed "Download all" link for one person (valid 10 minutes, like single-file links). `name` becomes the .zip's name.
export function zipHref(ownerType: string, ownerId: string, userId: string, name: string, secret = process.env.SESSION_SECRET ?? ""): string {
  const q = new URLSearchParams({ type: ownerType, id: ownerId, name: safeName(name), t: signDownload(zipKey(ownerType, ownerId), userId, secret) });
  return `/api/files/zip?${q.toString()}`;
}

// Two files with the same name both survive: the second becomes "name (2).jpg".
export function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((n) => {
    const key = n.toLowerCase();
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    if (count === 1) return n;
    const dot = n.lastIndexOf(".");
    return dot > 0 ? `${n.slice(0, dot)} (${count})${n.slice(dot)}` : `${n} (${count})`;
  });
}

// Already-compressed formats are stored as they are (faster, and squeezing them again saves nothing).
const STORED = /\.(jpe?g|png|gif|webp|mp4|mov|webm|zip|xlsx|docx|pptx|pdf)$/i;

export async function zipOwnerFiles(
  db: PrismaClient, storage: StorageProvider, actor: FileActor, ownerType: string, ownerId: string, maxBytes = ZIP_MAX_BYTES,
): Promise<{ count: number; bytes: Uint8Array }> {
  // A record you may not read looks exactly like a record with no files
  if (!(await authorizeOwner(db, actor, ownerType, ownerId, "read"))) throw new FileError("No files to download.");
  const files = await db.storedFile.findMany({ where: { organizationId: actor.organizationId, ownerType, ownerId, deletedAt: null }, orderBy: { createdAt: "asc" } });
  if (files.length === 0) throw new FileError("No files to download.");
  const total = files.reduce((s, f) => s + f.size, 0);
  if (total > maxBytes) throw new FileError(`These files come to ${Math.round(total / 1048576)} MB, more than the ${Math.round(maxBytes / 1048576)} MB a single download can hold. Download them one by one.`);
  const names = uniqueNames(files.map((f) => f.filename));
  const entries: Zippable = {};
  for (let i = 0; i < files.length; i++) {
    const bytes = await storage.get(files[i].storageKey);
    entries[names[i]] = [new Uint8Array(bytes), { level: STORED.test(names[i]) ? 0 : 6, mtime: files[i].createdAt }];
  }
  return { count: files.length, bytes: zipSync(entries) };
}
