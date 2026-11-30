import { audit } from "@/lib/auth";
import { db } from "@/lib/db";
import { clientMessage, clientNewRequest, clientRequests } from "@/lib/mobile-client";
import { isResponse, json, readJson, requireMobileClient, str } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const a = await requireMobileClient(req);
  if (isResponse(a)) return a;
  return json({ requests: await clientRequests(db, a.user) });
}

// { subject, body, priority?, projectId? }: a new request to the account team (they are notified by the support service).
export async function POST(req: Request) {
  const a = await requireMobileClient(req);
  if (isResponse(a)) return a;
  const b = await readJson(req);
  try {
    const r = await clientNewRequest(db, a.user, { subject: str(b.subject, 200), body: str(b.body, 4000), priority: str(b.priority, 10), projectId: str(b.projectId, 60) || null });
    await audit(a.user, { action: "portal.support_request", entity: "SupportRequest", entityId: r.id, after: { via: "mobile" } });
    return json({ id: r.id });
  } catch (e) {
    const m = clientMessage(e);
    if (m) return json({ error: m }, 400);
    throw e;
  }
}
