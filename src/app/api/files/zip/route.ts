import { NextResponse } from "next/server";
import { requireSession, toFileActor } from "@/lib/auth";
import { db } from "@/lib/db";
import { verifyDownload } from "@/lib/files";
import { FileError } from "@/lib/file-validation";
import { safeName, zipKey, zipOwnerFiles } from "@/lib/files-zip";
import { serveBytes } from "@/lib/serve-bytes";
import { defaultStorage } from "@/lib/storage";

export const dynamic = "force-dynamic";

// "Download all": every file on one record as a .zip. Same protection as a single file: a sign-in, a link signed for this
// person and this record that has not expired, and the record's own read rule. A refusal is a plain 404.
export async function GET(req: Request) {
  const user = await requireSession();
  const q = new URL(req.url).searchParams;
  const type = q.get("type") ?? "";
  const id = q.get("id") ?? "";
  const ok = verifyDownload(q.get("t") ?? "", process.env.SESSION_SECRET ?? "");
  if (!ok || ok.fileId !== zipKey(type, id) || ok.userId !== user.id) return new NextResponse("Not found", { status: 404 });
  try {
    const { bytes } = await zipOwnerFiles(db, defaultStorage(), toFileActor(user), type, id);
    return serveBytes(req, Buffer.from(bytes), { contentType: "application/zip", filename: `${safeName(q.get("name") ?? "", "files")}.zip`, inline: false });
  } catch (e) {
    if (e instanceof FileError) return new NextResponse(e.message, { status: e.message.startsWith("No files") ? 404 : 413, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    throw e;
  }
}
