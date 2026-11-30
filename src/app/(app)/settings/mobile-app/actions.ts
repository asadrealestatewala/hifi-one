"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit, requirePermission } from "@/lib/auth";
import { AppReleaseError, deleteRelease, makeCurrent, updateNotes } from "@/lib/app-releases";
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
