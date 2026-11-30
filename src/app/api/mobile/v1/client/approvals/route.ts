import { audit } from "@/lib/auth";
import { db } from "@/lib/db";
import { clientApprovals, clientApproveAllPosts, clientDecide, clientMessage } from "@/lib/mobile-client";
import { isResponse, json, readJson, requireMobileClient, str } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

// Work waiting for the client's decision: project deliverables and content posts.
export async function GET(req: Request) {
  const a = await requireMobileClient(req);
  if (isResponse(a)) return a;
  return json(await clientApprovals(db, a.user));
}

// { type: "deliverable" | "post", id, decision: "approve" | "changes", note } or { approveAllPosts: true }
export async function POST(req: Request) {
  const a = await requireMobileClient(req);
  if (isResponse(a)) return a;
  const b = await readJson(req);
  try {
    if (b.approveAllPosts === true) {
      const r = await clientApproveAllPosts(db, a.user);
      await audit(a.user, { action: "portal.content_approve_all", entity: "ContentItem", after: { moved: r.moved, failed: r.failed.length, via: "mobile" } });
      return json({ moved: r.moved, failed: r.failed.length });
    }
    const p = { type: str(b.type, 20), id: str(b.id, 60), decision: str(b.decision, 20), note: str(b.note, 1000) };
    await clientDecide(db, a.user, p);
    await audit(a.user, { action: p.type === "post" ? `portal.content_${p.decision}` : `portal.deliverable_${p.decision === "approve" ? "approve" : "changes"}`, entity: p.type === "post" ? "ContentItem" : "Deliverable", entityId: p.id, after: { via: "mobile" } });
    return json({ ok: true });
  } catch (e) {
    const m = clientMessage(e);
    if (m) return json({ error: m }, 400);
    throw e;
  }
}
