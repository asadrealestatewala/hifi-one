// Creating a lead and moving it through the pipeline, shared by the website's actions and the mobile app's API so both follow
// one set of rules: record scope, the duplicate guard, Closed Won through approval or conversion, the automatic project, audit.
// Callers check the permission (crm.edit) first; `via` marks entries made from the phone.
import { z } from "zod";
import { audit, type SessionUser } from "./auth";
import { convertLead } from "./conversion";
import { requestConversion } from "./conversion-requests";
import { ensureContactForLead } from "./crm-contacts";
import { db } from "./db";
import { dateInZone } from "./hr-rules";
import { DuplicateLeadError, canonicalPhone, createLeadGuarded, presentDuplicate, prospectsWithKey } from "./lead-duplicates";
import { leadScope, normalizePhone } from "./leads";
import { LedgerError } from "./ledger-math";
import { projectForWonLead } from "./project-automations";

type Via = { via?: "mobile" };
const tag = (after: Record<string, unknown>, o: Via) => (o.via ? { ...after, via: o.via } : after);

// A won lead whose service plan has a project template starts the client's project from it. The win itself never fails
// because of this step; a failure is written to the audit log so someone can create the project by hand.
export async function startWonProject(user: SessionUser, leadId: string): Promise<boolean> {
  try {
    const profile = await db.companyProfile.findFirst({ where: { organizationId: user.organizationId, isDefault: true }, select: { timezone: true } });
    const r = await projectForWonLead(db, { organizationId: user.organizationId, leadId, actorId: user.id, today: dateInZone(new Date(), profile?.timezone ?? "UTC") });
    if (r) await audit(user, { action: "project.create", entity: "Project", entityId: r.projectId, after: { number: r.number, name: r.name, managerId: r.managerId, template: r.template, fromLead: leadId, tasks: r.applied.tasks, milestones: r.applied.milestones, automatic: true } });
    return !!r;
  } catch (e) {
    await audit(user, { action: "project.auto_create_failed", entity: "Lead", entityId: leadId, after: { error: e instanceof Error ? e.message.slice(0, 300) : "unknown" } });
    return false;
  }
}

export type MoveResult = { ok: true; info?: string } | { ok: false; error: string };

// Moves a lead to another stage. Closed Won is a controlled conversion, never just a label change: without crm.convert it becomes
// an approval request to the sales managers and the lead stays where it is.
export async function changeLeadStage(user: SessionUser, leadId: string, stageId: string, o: Via = {}): Promise<MoveResult> {
  const lead = await db.lead.findFirst({ where: { id: leadId, ...leadScope(user) }, include: { stage: true } });
  if (!lead) return { ok: false, error: "Lead not found or not accessible." };
  const stage = await db.pipelineStage.findFirst({ where: { id: stageId, organizationId: user.organizationId } });
  if (!stage) return { ok: false, error: "Unknown stage." };
  if (stage.id === lead.stageId) return { ok: true };
  if (stage.isWon) {
    if (!user.permissions.has("crm.convert")) {
      try {
        const r = await requestConversion(db, { organizationId: user.organizationId, leadId: lead.id, requesterId: user.id, requesterName: user.name, wonStageId: stage.id });
        if (!r.alreadyPending) await audit(user, { action: "lead.convert_requested", entity: "Lead", entityId: lead.id, after: tag({ requestId: r.id }, o) });
        return { ok: true, info: r.alreadyPending ? "Already waiting for manager approval." : "Closed Won needs manager approval. Your request was sent to the sales managers; the lead stays in its stage until they approve." };
      } catch (e) {
        if (e instanceof LedgerError) return { ok: false, error: e.message };
        throw e;
      }
    }
    try {
      const r = await convertLead(db, { organizationId: user.organizationId, leadId: lead.id, actorId: user.id, wonStageId: stage.id });
      await audit(user, { action: "lead.convert", entity: "Lead", entityId: lead.id, after: tag({ clientId: r.clientId, invoiceId: r.invoiceId, alreadyConverted: r.alreadyConverted }, o) });
      if (!r.alreadyConverted) await startWonProject(user, lead.id);
    } catch (e) {
      if (e instanceof LedgerError) return { ok: false, error: e.message };
      throw e;
    }
    return { ok: true, info: "Closed Won. The client was created." };
  }
  await db.$transaction([
    db.lead.update({ where: { id: lead.id }, data: { stageId: stage.id, stageChangedAt: new Date() } }),
    db.leadActivity.create({ data: { leadId: lead.id, actorId: user.id, kind: "STAGE_CHANGE", body: `${lead.stage.name} → ${stage.name}` } }),
  ]);
  await audit(user, { action: "lead.stage_change", entity: "Lead", entityId: lead.id, before: { stage: lead.stage.name }, after: tag({ stage: stage.name }, o) });
  return { ok: true };
}

const opt = z.string().trim().max(500).optional().transform((v) => (v ? v : null));
export const leadInputSchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(200),
  company: opt,
  email: z.string().trim().email("Enter a valid email").or(z.literal("")).optional().transform((v) => (v ? v.toLowerCase() : null)),
  phone: opt,
  country: opt,
  city: opt,
  preferredContact: z.enum(["CALL", "WHATSAPP", "EMAIL", "SMS"]).or(z.literal("")).optional().transform((v) => (v ? v : null)),
  expectedCloseDate: z.string().trim().optional().transform((v) => (v ? v : null)),
  campaignId: opt,
  tags: z.string().trim().max(300).optional().transform((v) => (v ? v.split(",").map((x) => x.trim().toLowerCase().slice(0, 30)).filter(Boolean).slice(0, 12) : [])),
  source: opt,
  serviceInterest: opt,
  dealValue: z.string().trim().optional().transform((v) => (v ? v : null)),
  currency: z.enum(["PKR", "USD", "AED", "GBP"]).default("USD"),
  priority: z.enum(["LOW", "MEDIUM", "HIGH"]).default("MEDIUM"),
  confirmDuplicate: z.union([z.string(), z.boolean()]).optional(),
});

export type CreateLeadResult =
  | { ok: true; leadId: string }
  | { ok: false; error: string; duplicate?: { href: string | null; existingLeadId: string | null; canConfirm: boolean } };

// Creates a lead in the first stage, assigned to its creator, behind the duplicate guard.
export async function createLeadRecord(user: SessionUser, raw: Record<string, unknown>, o: Via = {}): Promise<CreateLeadResult> {
  const parsed = leadInputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const d = parsed.data;
  if (d.dealValue !== null && !/^\d{1,12}(\.\d{1,2})?$/.test(d.dealValue)) return { ok: false, error: "Deal value must be a positive number" };
  if (d.expectedCloseDate && Number.isNaN(Date.parse(d.expectedCloseDate))) return { ok: false, error: "Enter a valid expected closing date" };
  if (d.campaignId && !(await db.campaign.findFirst({ where: { id: d.campaignId, organizationId: user.organizationId } }))) return { ok: false, error: "Unknown campaign" };
  const phoneTyped = normalizePhone(d.phone);
  const phone = phoneTyped ? await canonicalPhone(db, user.organizationId, phoneTyped, d.country) : null;
  const stage = await db.pipelineStage.findFirst({ where: { organizationId: user.organizationId }, orderBy: { sortOrder: "asc" } });
  if (!stage) return { ok: false, error: "The pipeline has no stages yet." };
  // One number, one record (DECISIONS.md 2026-12-28): a number or email already in Prospector becomes a lead from there (Log contact,
  // Interested), never as a second record. A sales agent (no crm.view_all) may never confirm past a duplicate, whatever the setting.
  const inProspector = await prospectsWithKey(db, user.organizationId, { phone, email: d.email });
  if (inProspector.length) {
    await audit(user, { action: "lead.duplicate_blocked", entity: "Prospect", entityId: inProspector[0], after: tag({ existingProspectId: inProspector[0], matchedOn: "prospect" }, o) });
    return { ok: false, error: "This phone number or email is already in Prospector. Open that prospect and log the call as Interested to make it a lead, or ask a sales manager.", duplicate: { href: null, existingLeadId: null, canConfirm: false } };
  }
  const strict = !user.permissions.has("crm.view_all");
  const confirm = !strict && (d.confirmDuplicate === true || (typeof d.confirmDuplicate === "string" && d.confirmDuplicate !== "" && d.confirmDuplicate !== "0"));
  let lead;
  try {
    lead = await createLeadGuarded(db, { organizationId: user.organizationId, email: d.email, phone, country: d.country, confirm, strict }, (tx) => tx.lead.create({
      data: {
        organizationId: user.organizationId,
        name: d.name, company: d.company, email: d.email, phone, country: d.country, city: d.city, source: d.source,
        preferredContact: d.preferredContact, expectedCloseDate: d.expectedCloseDate, tags: d.tags, campaignId: d.campaignId,
        serviceInterest: d.serviceInterest, dealValue: d.dealValue, currency: d.currency, priority: d.priority,
        stageId: stage.id, assignedToId: user.id, createdById: user.id,
        activities: { create: { kind: "CREATED", actorId: user.id, body: "Lead created" } },
      },
    }));
  } catch (e) {
    if (e instanceof DuplicateLeadError) {
      const shown = presentDuplicate(e.matches[0], user);
      await audit(user, { action: "lead.duplicate_blocked", entity: "Lead", entityId: e.matches[0]?.leadId, after: tag({ existingLeadId: e.matches[0]?.leadId, matchedOn: e.matches[0]?.matchedOn }, o) });
      return { ok: false, error: shown.text, duplicate: { href: shown.href, existingLeadId: shown.detail ? e.matches[0]?.leadId ?? null : null, canConfirm: e.canConfirm && !strict } };
    }
    throw e;
  }
  await ensureContactForLead(db, lead.id);
  await audit(user, { action: "lead.create", entity: "Lead", entityId: lead.id, after: tag({ name: lead.name, stage: stage.name }, o) });
  return { ok: true, leadId: lead.id };
}
