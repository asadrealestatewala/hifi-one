import { audit } from "@/lib/auth";
import { db } from "@/lib/db";
import { clientComment, clientMessage, clientProject } from "@/lib/mobile-client";
import { isResponse, json, readJson, requireMobileClient, str } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

// One of the client's projects with its client-visible tasks and shared comments. A project of another client looks like one that does not exist.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireMobileClient(req);
  if (isResponse(a)) return a;
  const p = await clientProject(db, a.user, (await params).id);
  return p ? json({ project: p }) : json({ error: "Project not found." }, 404);
}

// { taskId, body }: a comment on a client-visible task of this project, shared with the team.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireMobileClient(req);
  if (isResponse(a)) return a;
  const { id } = await params;
  const b = await readJson(req);
  const p = await clientProject(db, a.user, id);
  const taskId = str(b.taskId, 60);
  if (!p || !p.tasks.some((t) => t.id === taskId)) return json({ error: "Task not found." }, 404);
  try {
    const c = await clientComment(db, a.user, taskId, str(b.body, 2000));
    await audit(a.user, { action: "portal.task_comment", entity: "Task", entityId: taskId, after: { commentId: c.id, via: "mobile" } });
    return json({ ok: true });
  } catch (e) {
    const m = clientMessage(e);
    if (m) return json({ error: m }, 400);
    throw e;
  }
}
