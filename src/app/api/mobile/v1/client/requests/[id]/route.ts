import { audit } from "@/lib/auth";
import { db } from "@/lib/db";
import { clientMessage, clientRequest, clientRequestReply } from "@/lib/mobile-client";
import { isResponse, json, readJson, requireMobileClient, str } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

// One request with the messages shared with the client (never internal notes).
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireMobileClient(req);
  if (isResponse(a)) return a;
  const r = await clientRequest(db, a.user, (await params).id);
  return r ? json({ request: r }) : json({ error: "Request not found." }, 404);
}

// { body }: the client's reply.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireMobileClient(req);
  if (isResponse(a)) return a;
  const { id } = await params;
  const b = await readJson(req);
  try {
    await clientRequestReply(db, a.user, id, str(b.body, 4000));
    await audit(a.user, { action: "portal.support_reply", entity: "SupportRequest", entityId: id, after: { via: "mobile" } });
    return json({ ok: true });
  } catch (e) {
    const m = clientMessage(e);
    if (m) return json({ error: m }, 400);
    throw e;
  }
}
