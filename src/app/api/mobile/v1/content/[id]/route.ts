import { audit } from "@/lib/auth";
import { db } from "@/lib/db";
import { isResponse, json, readJson, requireMobileUser, staffCaller, str } from "@/lib/mobile-api";
import { contentItem, moveContent, workMessage } from "@/lib/mobile-work";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireMobileUser(req, "content.view");
  if (isResponse(a)) return a;
  const d = await contentItem(db, staffCaller(a.user), (await params).id);
  return d ? json(d) : json({ error: "Post not found." }, 404);
}

// { to, comment? }: content.manage for review moves, content.publish for Scheduled and Published (checked in moveContent)
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireMobileUser(req, "content.view");
  if (isResponse(a)) return a;
  const { id } = await params;
  const b = await readJson(req);
  const u = staffCaller(a.user);
  try {
    const r = await moveContent(db, u, id, str(b.to, 30), str(b.comment, 1000));
    await audit(a.user, { ...r.audit, after: { via: "mobile" } });
    return json({ message: r.message, ...(await contentItem(db, u, id)) });
  } catch (e) {
    const m = workMessage(e);
    if (m) return json({ error: m }, m === "You do not have access to this." ? 403 : 409);
    throw e;
  }
}
