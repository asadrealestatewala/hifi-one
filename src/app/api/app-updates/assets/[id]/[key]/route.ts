import fs from "node:fs";
import { Readable } from "node:stream";
import { updateAsset } from "@/lib/app-updates";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Public by design: the files of an update (the screens bundle and images), named in its signed manifest.
// The phone checks each file's hash against that manifest; only files the manifest names are served.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; key: string }> }): Promise<Response> {
  const { id, key } = await params;
  const found = await updateAsset(db, id, key);
  if (!found) return new Response("Not found", { status: 404 });
  const size = fs.statSync(found.file).size;
  const body = Readable.toWeb(fs.createReadStream(found.file)) as unknown as ReadableStream;
  return new Response(body, { headers: { "content-type": found.contentType, "content-length": String(size), "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" } });
}
