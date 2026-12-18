"use server";

import { withToast } from "@/lib/toast";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit, requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { leadScope } from "@/lib/leads";
import { approveConversion, rejectConversion, type DecisionResult } from "@/lib/conversion-requests";
import { mirrorLeadActivity } from "@/lib/crm-contacts";
import { LedgerError } from "@/lib/ledger-math";
import { changeLeadStage, createLeadRecord, startWonProject, type MoveResult } from "@/lib/lead-actions";

export type { MoveResult } from "@/lib/lead-actions";

export async function createLead(formData: FormData) {
  const user = await requirePermission("crm.edit");
  const r = await createLeadRecord(user, Object.fromEntries(formData));
  if (!r.ok) {
    const dup = r.duplicate;
    redirect(`/leads?error=${encodeURIComponent(r.error)}${dup?.href ? `&dupHref=${encodeURIComponent(dup.href)}` : ""}${dup?.canConfirm ? "&dup=1" : ""}`);
  }
  revalidatePath("/leads");
  redirect(withToast(`/leads/${r.leadId}`, "lead-added"));
}

// Used by the board (drag and drop) and the stage selector on the lead page.
export async function moveLead(leadId: string, stageId: string): Promise<MoveResult> {
  const user = await requirePermission("crm.edit");
  const r = await changeLeadStage(user, leadId, stageId);
  if (r.ok) {
    revalidatePath("/pipeline");
    revalidatePath("/leads");
    revalidatePath(`/leads/${leadId}`);
  }
  return r;
}

export async function addNote(formData: FormData) {
  const user = await requirePermission("crm.edit");
  const leadId = String(formData.get("leadId"));
  const body = String(formData.get("body") ?? "").trim().slice(0, 2000);
  if (!body) return;
  const lead = await db.lead.findFirst({ where: { id: leadId, ...leadScope(user) } });
  if (!lead) return;
  const na = await db.leadActivity.create({ data: { leadId, actorId: user.id, kind: "NOTE", body } });
  await mirrorLeadActivity(db, na.id);
  revalidatePath(`/leads/${leadId}`);
}

export async function approveConversionAction(requestId: string): Promise<DecisionResult> {
  const user = await requirePermission("crm.convert");
  const r = await approveConversion(db, { organizationId: user.organizationId, requestId, actorId: user.id }).catch((e) => {
    if (e instanceof LedgerError) return { ok: false, error: e.message } as DecisionResult;
    throw e;
  });
  if (r.ok) await audit(user, { action: "lead.convert", entity: "LeadConversionRequest", entityId: requestId, after: { clientId: r.conversion?.clientId, invoiceId: r.conversion?.invoiceId } });
  if (r.ok && r.conversion && !r.conversion.alreadyConverted) {
    const req = await db.leadConversionRequest.findFirst({ where: { id: requestId, organizationId: user.organizationId }, select: { leadId: true } });
    if (req) await startWonProject(user, req.leadId);
  }
  revalidatePath("/leads/approvals");
  revalidatePath("/pipeline");
  revalidatePath("/leads");
  return r;
}

export async function rejectConversionAction(requestId: string, reason: string): Promise<DecisionResult> {
  const user = await requirePermission("crm.convert");
  const r = await rejectConversion(db, { organizationId: user.organizationId, requestId, actorId: user.id, reason });
  if (r.ok) await audit(user, { action: "lead.convert_rejected", entity: "LeadConversionRequest", entityId: requestId, after: { reason: reason.trim().slice(0, 500) } });
  revalidatePath("/leads/approvals");
  return r;
}
