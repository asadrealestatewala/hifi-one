"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit, requirePermission, type SessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { DiscoveryError, inviteByStaff, runDiscovery, saveSettings, setOutcome, stopInvite } from "@/lib/discovery";
import { leadScope } from "@/lib/leads";

const s = (f: FormData, k: string) => String(f.get(k) ?? "");
const go = (to: string, kind: "error" | "saved", m: string): never => redirect(`${to}${to.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(m)}`);

export async function saveDiscoverySettingsAction(formData: FormData): Promise<void> {
  const user = await requirePermission("leadsources.manage");
  const back = "/leads/discovery/settings";
  try {
    const { before, after } = await saveSettings(db, {
      organizationId: user.organizationId, actorId: user.id,
      input: {
        enabled: formData.get("enabled") === "on", hostName: s(formData, "hostName"), hostTitle: s(formData, "hostTitle"), hostPhotoUrl: s(formData, "hostPhotoUrl"),
        hostUserId: s(formData, "hostUserId") || null, mailboxId: s(formData, "mailboxId") || null, dailyCap: Number(s(formData, "dailyCap")), backfillDays: Number(s(formData, "backfillDays")),
        daysAhead: Number(s(formData, "daysAhead")), lunchStart: s(formData, "lunchStart"), clientEarliest: s(formData, "clientEarliest"), clientLatest: s(formData, "clientLatest"),
        nudgeDays: s(formData, "nudgeDays"), bookedStageId: s(formData, "bookedStageId") || null,
      },
    });
    const pick = (x: typeof after | null) => x && { enabled: x.enabled, hostName: x.hostName, hostTitle: x.hostTitle, hostUserId: x.hostUserId, mailboxId: x.mailboxId, dailyCap: x.dailyCap, backfillDays: x.backfillDays, daysAhead: x.daysAhead, nudgeDays: x.nudgeDays };
    await audit(user, { action: "discovery.settings", entity: "DiscoverySettings", entityId: user.organizationId, before: pick(before), after: pick(after) });
    // Turning invites on sends the first batch now rather than at the next 5-minute run
    if (after.enabled && !before?.enabled) void runDiscovery(db, { organizationId: user.organizationId }).catch((e) => console.error("Discovery first run failed", e));
  } catch (e) {
    if (e instanceof DiscoveryError) go(back, "error", e.message);
    throw e;
  }
  revalidatePath("/leads/discovery");
  go(back, "saved", "Saved.");
}

async function scopedLead(user: SessionUser, leadId: string) {
  if (!(await db.lead.findFirst({ where: { id: leadId, ...leadScope(user) }, select: { id: true } }))) redirect("/leads");
}

export async function sendInviteAction(formData: FormData): Promise<void> {
  const user = await requirePermission("crm.edit");
  const leadId = s(formData, "leadId");
  const back = `/leads/${leadId}`;
  await scopedLead(user, leadId);
  try {
    const inv = await inviteByStaff(db, { organizationId: user.organizationId, leadId });
    await audit(user, { action: "discovery.invite", entity: "Lead", entityId: leadId, after: { inviteId: inv.id } });
    void runDiscovery(db, { organizationId: user.organizationId }).catch((e) => console.error("Discovery send failed", e));
  } catch (e) {
    if (e instanceof DiscoveryError) go(back, "error", e.message);
    throw e;
  }
  go(back, "saved", "Discovery call invite queued. It goes out within a few minutes while invites are turned on.");
}

export async function stopInviteAction(formData: FormData): Promise<void> {
  const user = await requirePermission("crm.edit");
  const leadId = s(formData, "leadId");
  const back = `/leads/${leadId}`;
  await scopedLead(user, leadId);
  try {
    const inv = await db.discoveryInvite.findFirst({ where: { leadId, organizationId: user.organizationId }, select: { id: true } });
    if (!inv) throw new DiscoveryError("This lead has no invite.");
    await stopInvite(db, { organizationId: user.organizationId, inviteId: inv.id });
    await db.leadActivity.create({ data: { leadId, actorId: user.id, kind: "EMAIL", body: "Stopped the discovery call invite emails" } });
    await audit(user, { action: "discovery.stop", entity: "Lead", entityId: leadId });
  } catch (e) {
    if (e instanceof DiscoveryError) go(back, "error", e.message);
    throw e;
  }
  go(back, "saved", "No more discovery call emails go to this lead.");
}

export async function bookingOutcomeAction(formData: FormData): Promise<void> {
  const user = await requirePermission("crm.edit");
  const leadId = s(formData, "leadId");
  const back = `/leads/${leadId}`;
  await scopedLead(user, leadId);
  const status = s(formData, "status");
  if (!["CANCELLED", "ATTENDED", "NO_SHOW"].includes(status)) go(back, "error", "Choose what happened.");
  try {
    const b = await db.discoveryBooking.findFirst({ where: { id: s(formData, "bookingId"), leadId, organizationId: user.organizationId }, select: { id: true } });
    if (!b) throw new DiscoveryError("Booking not found.");
    await setOutcome(db, { organizationId: user.organizationId, bookingId: b.id, status: status as "CANCELLED" | "ATTENDED" | "NO_SHOW" });
    await audit(user, { action: `discovery.${status.toLowerCase()}`, entity: "DiscoveryBooking", entityId: b.id });
  } catch (e) {
    if (e instanceof DiscoveryError) go(back, "error", e.message);
    throw e;
  }
  revalidatePath("/leads/discovery");
  go(back, "saved", status === "CANCELLED" ? "Call cancelled. Let the Client know; their booking link lets them pick a new time." : "Saved.");
}
