"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit, requirePermission } from "@/lib/auth";
import { AppReleaseError, deleteRelease, makeCurrent, updateNotes } from "@/lib/app-releases";
import { AppUpdateError, deleteUpdate, goLive, rollBackToInstalled } from "@/lib/app-updates";
import { db } from "@/lib/db";

const BASE = "/settings/mobile-app";
const flash = (kind: "error" | "ok", m: string): never => redirect(`${BASE}?${kind}=${encodeURIComponent(m)}`);
const done = (m: string): never => {
  revalidatePath("/site/app");
  return flash("ok", m);
};

export async function makeReleaseCurrent(formData: FormData): Promise<void> {
  const user = await requirePermission("app.publish");
  const id = String(formData.get("id") ?? "");
  let version = "";
  try {
    const r = await makeCurrent(db, { organizationId: user.organizationId, releaseId: id });
    version = r.version;
    await audit(user, { action: "app_release.make_current", entity: "AppRelease", entityId: r.id, after: { version: r.version } });
  } catch (e) {
    if (e instanceof AppReleaseError) return flash("error", e.message);
    throw e;
  }
  return done(`The website now offers version ${version}.`);
}

export async function saveReleaseNotes(formData: FormData): Promise<void> {
  const user = await requirePermission("app.publish");
  const id = String(formData.get("id") ?? "");
  try {
    await updateNotes(db, { organizationId: user.organizationId, releaseId: id, notes: String(formData.get("notes") ?? "") });
    await audit(user, { action: "app_release.notes", entity: "AppRelease", entityId: id });
  } catch (e) {
    if (e instanceof AppReleaseError) return flash("error", e.message);
    throw e;
  }
  return done("\"What's new\" saved.");
}

export async function removeRelease(formData: FormData): Promise<void> {
  const user = await requirePermission("app.publish");
  const id = String(formData.get("id") ?? "");
  let version = "";
  try {
    const r = await deleteRelease(db, { organizationId: user.organizationId, releaseId: id });
    version = r.version;
    await audit(user, { action: "app_release.delete", entity: "AppRelease", entityId: r.id, before: { version: r.version, size: r.size, sha256: r.sha256 } });
  } catch (e) {
    if (e instanceof AppReleaseError) return flash("error", e.message);
    throw e;
  }
  return done(`Version ${version} removed.`);
}

// ---------- automatic updates (screens sent to installed phones) ----------

const updateFailed = (e: unknown) => {
  if (e instanceof AppUpdateError) return flash("error", e.message);
  throw e;
};

export async function sendUpdateToPhones(formData: FormData): Promise<void> {
  const user = await requirePermission("app.publish");
  const id = String(formData.get("id") ?? "");
  let version = "";
  try {
    const u = await goLive(db, { organizationId: user.organizationId, updateId: id });
    version = u.appVersion;
    await audit(user, { action: "app_update.go_live", entity: "AppUpdate", entityId: u.id, after: { appVersion: u.appVersion, runtimeVersion: u.runtimeVersion } });
  } catch (e) {
    return updateFailed(e);
  }
  return flash("ok", `Phones get version ${version} the next time the app opens.`);
}

export async function goBackToInstalled(formData: FormData): Promise<void> {
  const user = await requirePermission("app.publish");
  try {
    const r = await rollBackToInstalled(db, { organizationId: user.organizationId, userId: user.id, runtimeVersion: String(formData.get("runtimeVersion") ?? "") });
    await audit(user, { action: "app_update.roll_back", entity: "AppUpdate", entityId: r.id, after: { runtimeVersion: r.runtimeVersion } });
  } catch (e) {
    return updateFailed(e);
  }
  return flash("ok", "Phones go back to the version inside the installed app the next time it opens.");
}

export async function removeUpdate(formData: FormData): Promise<void> {
  const user = await requirePermission("app.publish");
  const id = String(formData.get("id") ?? "");
  let version = "";
  try {
    const u = await deleteUpdate(db, { organizationId: user.organizationId, updateId: id });
    version = u.appVersion;
    await audit(user, { action: "app_update.delete", entity: "AppUpdate", entityId: u.id, before: { appVersion: u.appVersion, kind: u.kind, size: u.size } });
  } catch (e) {
    return updateFailed(e);
  }
  return flash("ok", version ? `Update ${version} removed.` : "Removed.");
}
