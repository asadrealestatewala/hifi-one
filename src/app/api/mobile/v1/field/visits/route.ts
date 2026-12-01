import { audit, toFileActor } from "@/lib/auth";
import { db } from "@/lib/db";
import { attachVisitPhotos, MAX_PHOTOS_PER_VISIT, recordVisit, type VisitInput } from "@/lib/field-visits";
import { isResponse, json, requireMobileUser } from "@/lib/mobile-api";
import { ProspectorError } from "@/lib/prospector";
import { defaultStorage } from "@/lib/storage";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// The app's version of the website's /api/field/visits: one visit per request (multipart: details as fields, up to 6 photos).
// A retry with the same clientRef returns the saved visit, so the phone's offline queue can resend safely. 4xx = keep and show
// the problem; 5xx or no answer = try again later.
const TEXT_FIELDS: (keyof VisitInput)[] = ["clientRef", "prospectId", "name", "ownerName", "phone", "country", "email", "address", "city", "outcome", "reason", "note", "followUpOn", "visitedAt", "lat", "lng", "accuracyM"];
const MAX_PHOTO_BYTES = 6 * 1024 * 1024;

export async function POST(req: Request) {
  const a = await requireMobileUser(req, "field.capture");
  if (isResponse(a)) return a;
  const user = a.user;
  let form: FormData;
  try { form = await req.formData(); } catch { return json({ error: "The visit could not be read." }, 400); }
  const input: VisitInput = {};
  for (const k of TEXT_FIELDS) { const v = form.get(k); if (typeof v === "string" && v !== "") (input as Record<string, unknown>)[k] = v; }
  input.differentBusiness = form.get("differentBusiness") === "1";
  const files = form.getAll("photo").filter((f): f is File => f instanceof File && f.size > 0).slice(0, MAX_PHOTOS_PER_VISIT);
  const categories = form.getAll("photoCategory").map(String);
  for (const f of files) if (f.size > MAX_PHOTO_BYTES) return json({ error: "A photo is larger than 6 MB. Take it again.", field: "photos" }, 400);
  try {
    const r = await recordVisit(db, user, input);
    const photos = await attachVisitPhotos(db, defaultStorage(), toFileActor(user), r.visitId, await Promise.all(files.map(async (f, i) => ({ name: f.name, bytes: Buffer.from(await f.arrayBuffer()), category: categories[i] ?? "PREMISES" }))));
    if (!r.replayed) await audit(user, { action: "field.visit", entity: "ProspectVisit", entityId: r.visitId, after: { prospectId: r.prospectId, outcome: r.outcome, created: r.created, photos: photos.saved, via: "mobile" } });
    return json({ ok: true, ...r, photos });
  } catch (e) {
    if (e instanceof ProspectorError) return json({ error: e.message, field: e.field ?? null }, 409);
    throw e;
  }
}
