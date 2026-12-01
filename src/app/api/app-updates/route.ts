import { answerPhone } from "@/lib/app-updates";
import { db } from "@/lib/db";
import { websiteOrganizationId } from "@/lib/site-forms";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Public by design: installed phones ask here (expo-updates protocol 1) whether a newer screens package is live.
// Everything sent is signed with the server's key; the app refuses anything else, so this needs no sign-in.
export async function GET(req: Request): Promise<Response> {
  const h = req.headers;
  const q = new URL(req.url).searchParams;
  const orgId = await websiteOrganizationId(db);
  const a = await answerPhone(db, orgId, {
    platform: h.get("expo-platform") ?? q.get("platform"),
    runtimeVersion: h.get("expo-runtime-version") ?? q.get("runtime-version"),
    protocolVersion: h.get("expo-protocol-version"),
    currentUpdateId: h.get("expo-current-update-id"),
    embeddedUpdateId: h.get("expo-embedded-update-id"),
  });
  const base = { "expo-protocol-version": "1", "expo-sfv-version": "0", "cache-control": "private, max-age=0" };
  if (a.status === 204) return new Response(null, { status: 204, headers: base });
  if (a.status === 400) return Response.json({ error: a.error }, { status: 400, headers: base });
  return new Response(a.body, { status: 200, headers: { ...base, "content-type": a.contentType } });
}
