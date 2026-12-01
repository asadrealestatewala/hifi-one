"use server";

import { redirect } from "next/navigation";
import { audit, requireClientUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { CloutError, addClientLink, deletePost, refreshCampaignNow, refreshPostNow, setCampaignTimer, clientScope } from "@/lib/clout";

const s = (f: FormData, k: string) => String(f.get(k) ?? "");
const flash = (to: string, kind: "error" | "ok", m: string): never => redirect(`${to}${to.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(m)}`);

// The client id always comes from the signed-in portal user; the ids in the form only choose among that client's own records.
export async function portalRefreshPost(formData: FormData): Promise<void> {
  const user = await requireClientUser();
  const id = s(formData, "postId");
  const to = `/portal/clout/${encodeURIComponent(id)}`;
  try {
    const org = (await db.client.findUniqueOrThrow({ where: { id: user.clientId }, select: { organizationId: true } })).organizationId;
    const r = await refreshPostNow(db, { organizationId: org, postId: id, where: clientScope(user.clientId) });
    return flash(to, r.outcome === "ok" ? "ok" : "error", r.outcome === "ok" ? "Numbers updated." : "The platform did not answer just now. We will try again shortly.");
  } catch (e) {
    if (e instanceof CloutError) return flash(to, "error", e.message);
    throw e;
  }
}

export async function portalRefreshCampaign(formData: FormData): Promise<void> {
  const user = await requireClientUser();
  const id = s(formData, "cloutCampaignId");
  try {
    const org = (await db.client.findUniqueOrThrow({ where: { id: user.clientId }, select: { organizationId: true } })).organizationId;
    const n = await refreshCampaignNow(db, { organizationId: org, cloutCampaignId: id, where: { clientId: user.clientId } });
    return flash("/portal/clout", "ok", `${n} post${n === 1 ? "" : "s"} queued. The numbers update over the next few minutes.`);
  } catch (e) {
    if (e instanceof CloutError) return flash("/portal/clout", "error", e.message);
    throw e;
  }
}

export async function portalSetTimer(formData: FormData): Promise<void> {
  const user = await requireClientUser();
  const id = s(formData, "cloutCampaignId");
  try {
    const cc = await db.cloutCampaign.findFirst({ where: { id, clientId: user.clientId }, select: { id: true, organizationId: true } });
    if (!cc) throw new CloutError("Campaign not found.");
    const r = await setCampaignTimer(db, { organizationId: cc.organizationId, cloutCampaignId: cc.id, seconds: s(formData, "seconds") });
    return flash("/portal/clout", "ok", r.fellBack > 0 ? `Timer saved. Your plan allows ${r.fastPosts} post${r.fastPosts === 1 ? "" : "s"} on the fast lane, so ${r.fellBack} now update every 15 minutes.` : "Timer saved.");
  } catch (e) {
    if (e instanceof CloutError) return flash("/portal/clout", "error", e.message);
    throw e;
  }
}

// A Client pastes a reel or video link to track. Their own Client id, never the form's.
export async function portalAddLink(formData: FormData): Promise<void> {
  const user = await requireClientUser();
  const url = s(formData, "url");
  try {
    const org = (await db.client.findUniqueOrThrow({ where: { id: user.clientId }, select: { organizationId: true } })).organizationId;
    const r = await addClientLink(db, { organizationId: org, clientId: user.clientId, userId: user.id, url });
    await audit(user, { action: "portal.clout_link.add", entity: "CloutPost", entityId: r.postId, after: { url: url.slice(0, 300) } });
    redirect(`/portal/clout/${r.postId}?ok=${encodeURIComponent(r.message)}`);
  } catch (e) {
    if (e instanceof CloutError) return flash("/portal/clout", "error", e.message);
    throw e;
  }
}

// A Client may stop tracking a link they pasted themselves (not posts their campaigns track), to free a place under their limit.
export async function portalRemoveLink(formData: FormData): Promise<void> {
  const user = await requireClientUser();
  const id = s(formData, "postId");
  try {
    const post = await db.cloutPost.findFirst({ where: { id, clientId: user.clientId, addedByClient: true }, select: { id: true, organizationId: true } });
    if (!post) throw new CloutError("Only links you added yourself can be removed here.");
    await deletePost(db, { organizationId: post.organizationId, postId: post.id });
    await audit(user, { action: "portal.clout_link.remove", entity: "CloutPost", entityId: post.id });
  } catch (e) {
    if (e instanceof CloutError) return flash(`/portal/clout/${encodeURIComponent(id)}`, "error", e.message);
    throw e;
  }
  return flash("/portal/clout", "ok", "Link removed. Its numbers are no longer tracked.");
}
