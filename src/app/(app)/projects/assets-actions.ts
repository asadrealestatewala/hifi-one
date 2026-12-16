"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit, requirePermission, toFileActor } from "@/lib/auth";
import { db } from "@/lib/db";
import { AssetError, createShare, deleteAsset, revokeShare, updateAsset } from "@/lib/project-assets";
import { LinkError, addLink, removeLink, setLinkSharing } from "@/lib/project-links";

const s = (f: FormData, k: string) => String(f.get(k) ?? "");
// Same-site paths only; a form cannot send the person to another site.
const safeReturn = (v: string | null | undefined, fallback: string) => (v && /^\/[^/\\]/.test(v) ? v : fallback);
const where = (f: FormData, projectId: string) => safeReturn(s(f, "returnTo"), `/projects/${projectId}`);
const back = (path: string, kind: "assetError" | "assetOk", m: string) => redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(m)}&tab=files#assets`);

// All four actions check the caller against the project inside the library service (only the project manager or people who manage projects).
export async function updateAssetAction(formData: FormData): Promise<void> {
  const user = await requirePermission("projects.view");
  const projectId = s(formData, "projectId");
  const path = where(formData, projectId);
  try {
    const a = await updateAsset(db, toFileActor(user), projectId, s(formData, "assetId"), { name: s(formData, "name"), folder: s(formData, "folder"), tags: s(formData, "tags"), description: s(formData, "description") });
    await audit(user, { action: "project.asset_updated", entity: "ProjectAsset", entityId: a.id, after: { name: a.name, folder: a.folder, tags: a.tags } });
  } catch (e) {
    if (e instanceof AssetError) return back(path, "assetError", e.message);
    throw e;
  }
  revalidatePath(`/projects/${projectId}`);
  revalidatePath(path.split("?")[0]);
  back(path, "assetOk", "Details saved.");
}

export async function deleteAssetAction(formData: FormData): Promise<void> {
  const user = await requirePermission("projects.view");
  const projectId = s(formData, "projectId");
  const path = where(formData, projectId);
  try {
    const a = await deleteAsset(db, toFileActor(user), projectId, s(formData, "assetId"));
    await audit(user, { action: "project.asset_removed", entity: "ProjectAsset", entityId: a.id, after: { name: a.name, folder: a.folder } });
  } catch (e) {
    if (e instanceof AssetError) return back(path, "assetError", e.message);
    throw e;
  }
  revalidatePath(`/projects/${projectId}`);
  revalidatePath(path.split("?")[0]);
  back(path, "assetOk", "Removed from the library. Share links no longer show it.");
}

export async function createShareAction(formData: FormData): Promise<void> {
  const user = await requirePermission("projects.view");
  const projectId = s(formData, "projectId");
  const path = where(formData, projectId);
  const days = s(formData, "days").trim();
  try {
    const sh = await createShare(db, toFileActor(user), {
      projectId, folder: s(formData, "folder") || null, label: s(formData, "label"), expiresInDays: days ? Number(days) : null, password: s(formData, "password"),
    });
    await audit(user, { action: "project.asset_share_created", entity: "ProjectAssetShare", entityId: sh.id, after: { project: projectId, folder: sh.folder, expiresAt: sh.expiresAt, password: Boolean(sh.passwordHash) } });
  } catch (e) {
    if (e instanceof AssetError) return back(path, "assetError", e.message);
    throw e;
  }
  revalidatePath(`/projects/${projectId}`);
  revalidatePath(path.split("?")[0]);
  back(path, "assetOk", "Share link created. Copy it from the list below.");
}

export async function revokeShareAction(formData: FormData): Promise<void> {
  const user = await requirePermission("projects.view");
  const projectId = s(formData, "projectId");
  const path = where(formData, projectId);
  try {
    await revokeShare(db, toFileActor(user), projectId, s(formData, "shareId"));
    await audit(user, { action: "project.asset_share_revoked", entity: "ProjectAssetShare", entityId: s(formData, "shareId"), after: { project: projectId } });
  } catch (e) {
    if (e instanceof AssetError) return back(path, "assetError", e.message);
    throw e;
  }
  revalidatePath(`/projects/${projectId}`);
  revalidatePath(path.split("?")[0]);
  back(path, "assetOk", "Link switched off. Anyone who opens it now sees that it is not available.");
}

// Links on the project (for example the Client's Google Drive folder). The service checks that the caller manages the project.
export async function addLinkAction(formData: FormData): Promise<void> {
  const user = await requirePermission("projects.view");
  const projectId = s(formData, "projectId");
  const path = where(formData, projectId);
  let shared = false;
  try {
    const l = await addLink(db, toFileActor(user), { projectId, label: s(formData, "label"), url: s(formData, "url"), sharedWithClient: s(formData, "sharedWithClient") === "1" });
    shared = l.sharedWithClient;
    await audit(user, { action: "project.link_added", entity: "ProjectLink", entityId: l.id, after: { project: projectId, label: l.label, url: l.url, client: l.sharedWithClient } });
  } catch (e) {
    if (e instanceof LinkError) return back(path, "assetError", e.message);
    throw e;
  }
  revalidatePath(`/projects/${projectId}`);
  back(path, "assetOk", shared ? "Link added. The team and the Client portal both show it now." : "Link added for the team.");
}

export async function setLinkSharingAction(formData: FormData): Promise<void> {
  const user = await requirePermission("projects.view");
  const projectId = s(formData, "projectId");
  const path = where(formData, projectId);
  const shared = s(formData, "shared") === "1";
  try {
    await setLinkSharing(db, toFileActor(user), { projectId, linkId: s(formData, "linkId"), shared });
    await audit(user, { action: shared ? "project.link_client_shown" : "project.link_client_hidden", entity: "ProjectLink", entityId: s(formData, "linkId"), after: { project: projectId } });
  } catch (e) {
    if (e instanceof LinkError) return back(path, "assetError", e.message);
    throw e;
  }
  revalidatePath(`/projects/${projectId}`);
  back(path, "assetOk", shared ? "The Client portal shows this link now." : "Hidden from the Client portal. The team still sees it.");
}

export async function removeLinkAction(formData: FormData): Promise<void> {
  const user = await requirePermission("projects.view");
  const projectId = s(formData, "projectId");
  const path = where(formData, projectId);
  try {
    await removeLink(db, toFileActor(user), { projectId, linkId: s(formData, "linkId") });
    await audit(user, { action: "project.link_removed", entity: "ProjectLink", entityId: s(formData, "linkId"), after: { project: projectId } });
  } catch (e) {
    if (e instanceof LinkError) return back(path, "assetError", e.message);
    throw e;
  }
  revalidatePath(`/projects/${projectId}`);
  back(path, "assetOk", "Link removed.");
}
