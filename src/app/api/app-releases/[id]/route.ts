import { audit, requirePermission } from "@/lib/auth";
import { AppReleaseError, MAX_CHUNK_BYTES, addPiece, finishRelease } from "@/lib/app-releases";
import { db } from "@/lib/db";
import { json } from "@/lib/meeting-http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// PUT ?seq=N with the raw bytes adds the next piece of the upload; POST {action:"finish"} closes it (size and file checks, checksum).
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("app.publish", { json: true });
  if (user instanceof Response) return user;
  const { id } = await params;
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_CHUNK_BYTES) return json({ error: "Piece too large" }, 413);
  try {
    const bytes = Buffer.from(await req.arrayBuffer());
    const seq = Number(new URL(req.url).searchParams.get("seq"));
    return json(await addPiece(db, { organizationId: user.organizationId, releaseId: id, userId: user.id, seq, bytes }));
  } catch (e) {
    if (e instanceof AppReleaseError) return json({ error: e.message }, 400);
    throw e;
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("app.publish", { json: true });
  if (user instanceof Response) return user;
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as { action?: string };
  if (b.action !== "finish") return json({ error: "Bad request" }, 400);
  try {
    const r = await finishRelease(db, { organizationId: user.organizationId, releaseId: id, userId: user.id });
    await audit(user, { action: "app_release.uploaded", entity: "AppRelease", entityId: r.id, after: { version: r.version, size: r.size, sha256: r.sha256, current: r.isCurrent } });
    return json({ version: r.version, current: r.isCurrent });
  } catch (e) {
    if (e instanceof AppReleaseError) return json({ error: e.message }, 400);
    throw e;
  }
}
