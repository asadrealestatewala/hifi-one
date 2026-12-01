import { audit, requirePermission } from "@/lib/auth";
import { AppUpdateError, MAX_PACKAGE_BYTES, publishUpdate, sizeMb } from "@/lib/app-updates";
import { db } from "@/lib/db";
import { appUrl } from "@/lib/email-template-store";
import { json } from "@/lib/meeting-http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Settings -> Mobile app -> Automatic updates: upload a screens package (zip from scripts/pack-app-update.mjs).
// Body: the zip itself; "What's new" in the x-notes header (URI-encoded). It is stored, not sent to phones yet.
export async function POST(req: Request): Promise<Response> {
  const user = await requirePermission("app.publish", { json: true });
  if (user instanceof Response) return user;
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > MAX_PACKAGE_BYTES) return json({ error: `The package is over ${sizeMb(MAX_PACKAGE_BYTES)} MB.` }, 400);
  const zip = new Uint8Array(await req.arrayBuffer());
  if (zip.byteLength === 0) return json({ error: "Choose the update package (.zip) to upload." }, 400);
  if (zip.byteLength > MAX_PACKAGE_BYTES) return json({ error: `The package is over ${sizeMb(MAX_PACKAGE_BYTES)} MB.` }, 400);
  let notes = "";
  try { notes = decodeURIComponent(req.headers.get("x-notes") ?? ""); } catch { notes = ""; }
  try {
    const u = await publishUpdate(db, { organizationId: user.organizationId, userId: user.id, zip, notes, origin: appUrl() });
    await audit(user, { action: "app_update.upload", entity: "AppUpdate", entityId: u.id, after: { appVersion: u.appVersion, runtimeVersion: u.runtimeVersion, size: u.size } });
    return json({ id: u.id, appVersion: u.appVersion });
  } catch (e) {
    if (e instanceof AppUpdateError) return json({ error: e.message }, 400);
    throw e;
  }
}
