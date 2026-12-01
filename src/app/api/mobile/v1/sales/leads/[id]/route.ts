import { audit } from "@/lib/auth";
import { CrmError, logActivity } from "@/lib/crm";
import { mirrorLeadActivity } from "@/lib/crm-contacts";
import { db } from "@/lib/db";
import { changeLeadStage } from "@/lib/lead-actions";
import { leadScope } from "@/lib/leads";
import { isResponse, json, readJson, requireMobileUser, staffCaller, str } from "@/lib/mobile-api";
import { salesLead } from "@/lib/mobile-sales";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireMobileUser(req, "crm.view");
  if (isResponse(a)) return a;
  const d = await salesLead(db, staffCaller(a.user), (await params).id);
  return d ? json(d) : json({ error: "Lead not found or not yours." }, 404);
}

// { action: "log", kind, outcome?, body?, nextFollowUp? }  or  { action: "stage", stageId }
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireMobileUser(req, "crm.edit");
  if (isResponse(a)) return a;
  const { id } = await params;
  const u = a.user;
  const b = await readJson(req);
  if (!(await db.lead.findFirst({ where: { id, ...leadScope(u) }, select: { id: true } }))) return json({ error: "Lead not found or not yours." }, 404);
  if (b.action === "stage") {
    const r = await changeLeadStage(u, id, str(b.stageId, 60), { via: "mobile" });
    if (!r.ok) return json({ error: r.error }, 409);
    return json({ message: r.info ?? "Stage changed.", ...(await salesLead(db, staffCaller(u), id)) });
  }
  if (b.action === "log") {
    try {
      const act = await logActivity(db, { organizationId: u.organizationId, leadId: id, actorId: u.id, kind: str(b.kind, 20), outcome: str(b.outcome, 20) || undefined, body: str(b.body, 2000), nextFollowUp: str(b.nextFollowUp, 40) || null });
      await mirrorLeadActivity(db, act.id);
      await audit(u, { action: "lead.activity", entity: "Lead", entityId: id, after: { kind: act.kind, outcome: act.outcome, via: "mobile" } });
    } catch (e) {
      if (e instanceof CrmError) return json({ error: e.message }, 409);
      throw e;
    }
    return json({ message: "Saved.", ...(await salesLead(db, staffCaller(u), id)) });
  }
  return json({ error: "Unknown action." }, 400);
}
