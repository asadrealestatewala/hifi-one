import { audit } from "@/lib/auth";
import { db } from "@/lib/db";
import { isResponse, json, readJson, requireMobileUser, staffCaller, str } from "@/lib/mobile-api";
import { supportAct, supportDetail, workMessage } from "@/lib/mobile-work";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireMobileUser(req, "support.view");
  if (isResponse(a)) return a;
  const d = await supportDetail(db, staffCaller(a.user), (await params).id);
  return d ? json(d) : json({ error: "Request not found." }, 404);
}

// { op: "reply", body, internal? } | { op: "status", status }
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireMobileUser(req, "support.manage");
  if (isResponse(a)) return a;
  const { id } = await params;
  const b = await readJson(req);
  const u = staffCaller(a.user);
  try {
    const r = b.op === "status" ? await supportAct(db, u, id, { op: "status", status: str(b.status, 20) })
      : b.op === "reply" ? await supportAct(db, u, id, { op: "reply", body: str(b.body, 4000), internal: b.internal === true }) : null;
    if (!r) return json({ error: "Unknown action." }, 400);
    await audit(a.user, { ...r.audit, after: { ...r.audit.after, via: "mobile" } });
    return json({ message: r.message, ...(await supportDetail(db, u, id)) });
  } catch (e) {
    const m = workMessage(e);
    if (m) return json({ error: m }, m === "You do not have access to this." ? 403 : 409);
    throw e;
  }
}
