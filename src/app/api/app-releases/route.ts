import { audit, requirePermission } from "@/lib/auth";
import { AppReleaseError, startRelease } from "@/lib/app-releases";
import { db } from "@/lib/db";
import { json } from "@/lib/meeting-http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Settings -> Mobile app: start uploading a new version. Body {version, notes, size}; the pieces follow with PUT /api/app-releases/<id>?seq=N.
export async function POST(req: Request) {
  const user = await requirePermission("app.publish", { json: true });
  if (user instanceof Response) return user;
  const b = (await req.json().catch(() => ({}))) as { version?: unknown; notes?: unknown; size?: unknown };
  try {
    const r = await startRelease(db, { organizationId: user.organizationId, userId: user.id, version: String(b.version ?? ""), notes: String(b.notes ?? ""), size: Number(b.size) });
    await audit(user, { action: "app_release.upload_start", entity: "AppRelease", entityId: r.id, after: { version: r.version, size: r.expectedSize } });
    return json({ releaseId: r.id });
  } catch (e) {
    if (e instanceof AppReleaseError) return json({ error: e.message }, 400);
    throw e;
  }
}
