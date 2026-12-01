import { audit } from "@/lib/auth";
import { db } from "@/lib/db";
import { companyToday, isResponse, json, readJson, requireMobileUser, staffCaller, str } from "@/lib/mobile-api";
import { projectDetail, reassignTask, workMessage } from "@/lib/mobile-work";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireMobileUser(req, "projects.view");
  if (isResponse(a)) return a;
  const d = await projectDetail(db, staffCaller(a.user), (await params).id, await companyToday(a.user.organizationId));
  return d ? json(d) : json({ error: "Project not found or not yours." }, 404);
}

// { action: "assign", taskId, userId | null }. Client requests are decided through /approvals (kind "clientRequests").
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireMobileUser(req, "tasks.edit");
  if (isResponse(a)) return a;
  const { id } = await params;
  const b = await readJson(req);
  if (b.action !== "assign") return json({ error: "Unknown action." }, 400);
  const u = staffCaller(a.user);
  try {
    const r = await reassignTask(db, u, { taskId: str(b.taskId, 60), userId: str(b.userId, 60) || null });
    await audit(a.user, { ...r.audit, after: { ...r.audit.after, via: "mobile" } });
    return json({ message: r.message, ...(await projectDetail(db, u, id, await companyToday(a.user.organizationId))) });
  } catch (e) {
    const m = workMessage(e);
    if (m) return json({ error: m }, m === "You do not have access to this." ? 403 : 409);
    throw e;
  }
}
