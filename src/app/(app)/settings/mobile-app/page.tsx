import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { listReleases, releasePath, sizeMb } from "@/lib/app-releases";
import { resolveApkSource } from "@/lib/mobile-app";
import { Badge, Empty, Notice, PageHeader, SubmitButton } from "@/components/ui";
import ConfirmButton from "@/components/ui/ConfirmButton";
import fs from "node:fs";
import { listUpdates, sizeMb as updateMb } from "@/lib/app-updates";
import { goBackToInstalled, makeReleaseCurrent, removeRelease, removeUpdate, saveReleaseNotes, sendUpdateToPhones } from "./actions";
import UploadRelease from "./UploadRelease";
import UploadUpdate from "./UploadUpdate";

export const dynamic = "force-dynamic";

const when = (d: Date) => d.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" });

// The next version to suggest: the newest one with its last number raised by one.
function nextVersion(latest: string | undefined): string {
  if (!latest) return "";
  const parts = latest.split(".").map(Number);
  parts[parts.length - 1] += 1;
  return parts.join(".");
}

export default async function MobileAppSettings({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const user = await requirePermission("app.publish");
  const sp = await searchParams;
  const releases = await listReleases(db, user.organizationId);
  const ready = releases.filter((r) => r.status === "READY");
  const current = ready.find((r) => r.isCurrent);
  const updates = await listUpdates(db, user.organizationId);
  const liveUpdate = updates.find((u) => u.isLive);
  const uploaders = await db.user.findMany({ where: { organizationId: user.organizationId, id: { in: [...new Set([...releases.map((r) => r.uploadedById), ...updates.map((u) => u.createdById)])] } }, select: { id: true, name: true } });
  const nameOf = (id: string) => uploaders.find((u) => u.id === id)?.name ?? "Someone";
  const onDisk = (id: string) => { try { return fs.statSync(releasePath(id)).isFile(); } catch { return false; } };
  const legacy = current ? null : resolveApkSource();

  return (
    <div className="max-w-4xl space-y-5">
      <PageHeader
        back={{ href: "/settings", label: "Settings" }}
        title="Mobile app"
        subtitle="The Android app your team and clients download from the website. Upload a new version here and choose which one the website offers."
        actions={<Link href="/site/app" target="_blank" className="btn-ghost">Open the download page</Link>}
      />
      {sp.ok && <Notice kind="ok">{sp.ok}</Notice>}
      {sp.error && <Notice kind="error">{sp.error}</Notice>}

      <section className="card space-y-1" aria-label="What the website offers">
        <h2 className="font-semibold">What the website offers now</h2>
        {current ? (
          <p className="text-sm">Version <strong>{current.version}</strong>, {sizeMb(current.size)} MB, offered since {when(current.publishedAt ?? current.createdAt)}. Downloaded {current.downloads} {current.downloads === 1 ? "time" : "times"}.</p>
        ) : legacy ? (
          <p className="text-sm">An older app file placed on the server by hand{legacy.sizeMb ? ` (${legacy.sizeMb} MB)` : ""}. Upload a version here to replace it; the page will then show its version and what is new.</p>
        ) : (
          <p className="text-sm">Nothing yet. The download page says the app is not published until you upload a version.</p>
        )}
        <p className="text-xs text-muted">Links people can use: hifimarketing.co/site/app (the page) and hifimarketing.co/api/app/android (the file itself).</p>
      </section>

      <UploadRelease suggestedVersion={nextVersion(ready[0]?.version)} />

      <section className="space-y-3" aria-label="Versions">
        <h2 className="font-semibold">Versions</h2>
        {releases.length === 0 && <Empty title="No versions uploaded">Upload the app file above. Each version you upload is kept here, so you can switch back if a new one has a problem.</Empty>}
        {releases.map((r) => (
          <article key={r.id} className="card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold">Version {r.version}</h3>
                {r.isCurrent && <Badge tone="success">On the website</Badge>}
                {r.status === "UPLOADING" && <Badge tone="warning">Upload not finished</Badge>}
                {r.status === "READY" && !onDisk(r.id) && <Badge tone="danger">File missing on the server</Badge>}
              </div>
              <p className="text-xs text-muted">{sizeMb(r.status === "READY" ? r.size : r.expectedSize)} MB · uploaded {when(r.createdAt)} by {nameOf(r.uploadedById)}{r.status === "READY" ? ` · ${r.downloads} downloads` : ""}</p>
            </div>
            {r.sha256 && <p className="break-all text-xs text-muted">SHA-256 <code>{r.sha256}</code></p>}
            {r.status === "READY" && (
              <form action={saveReleaseNotes} className="space-y-2">
                <input type="hidden" name="id" value={r.id} />
                <label className="label" htmlFor={`notes-${r.id}`}>What&apos;s new</label>
                <textarea id={`notes-${r.id}`} name="notes" defaultValue={r.notes} rows={2} maxLength={2000} className="input" />
                <SubmitButton className="btn-ghost" pendingText="Saving…">Save</SubmitButton>
              </form>
            )}
            <div className="flex flex-wrap gap-2">
              {r.status === "READY" && !r.isCurrent && (
                <form action={makeReleaseCurrent}>
                  <input type="hidden" name="id" value={r.id} />
                  <ConfirmButton className="btn" title={`Offer version ${r.version} on the website?`} message={`Everyone who downloads the app from now on gets version ${r.version}${current ? ` instead of ${current.version}` : ""}. Phones that already have the app are not changed.`} confirmLabel="Offer this version">Offer on website</ConfirmButton>
                </form>
              )}
              {!r.isCurrent && (
                <form action={removeRelease}>
                  <input type="hidden" name="id" value={r.id} />
                  <ConfirmButton title={`Remove version ${r.version}?`} message="The file is deleted from the server. You cannot switch back to this version afterwards." confirmLabel="Remove version">Remove</ConfirmButton>
                </form>
              )}
            </div>
          </article>
        ))}
      </section>

      <section className="card space-y-3" aria-label="Automatic updates">
        <div className="space-y-1">
          <h2 className="font-semibold">Automatic updates</h2>
          <p className="text-sm text-muted">New screens reach phones that already have the app the next time it opens, with no reinstall. A change to the app itself (for example a new phone permission) still needs a new version above; the app then asks people to install it with one tap.</p>
          <p className="text-sm">
            {liveUpdate?.kind === "UPDATE" ? <>Phones are on update <strong>{liveUpdate.appVersion}</strong>, sent {when(liveUpdate.liveAt ?? liveUpdate.createdAt)}.</>
              : liveUpdate?.kind === "ROLLBACK" ? <>Phones use the screens inside the installed app (set {when(liveUpdate.liveAt ?? liveUpdate.createdAt)}).</>
              : <>No update sent yet. Phones use the screens inside the installed app.</>}
          </p>
        </div>
        <UploadUpdate />
        {liveUpdate?.kind === "UPDATE" && (
          <form action={goBackToInstalled}>
            <input type="hidden" name="runtimeVersion" value={liveUpdate.runtimeVersion} />
            <ConfirmButton title="Go back to the installed version?" message={`Phones drop update ${liveUpdate.appVersion} the next time the app opens and use the screens that came with the installed app.`} confirmLabel="Go back">Go back to installed version</ConfirmButton>
          </form>
        )}
        {updates.length === 0 ? (
          <Empty title="No updates uploaded">Make a package with node scripts/pack-app-update.mjs and upload it above.</Empty>
        ) : (
          <ul className="divide-y divide-border">
            {updates.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="space-y-0.5">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    {u.kind === "ROLLBACK" ? "Back to installed version" : `Update ${u.appVersion}`}
                    {u.isLive && <Badge tone="success">On phones</Badge>}
                  </p>
                  <p className="text-xs text-muted">{u.kind === "UPDATE" ? `${updateMb(u.size)} MB · ` : ""}{when(u.createdAt)} by {nameOf(u.createdById)}{u.notes && u.kind === "UPDATE" ? ` · ${u.notes}` : ""}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {u.kind === "UPDATE" && !u.isLive && (
                    <form action={sendUpdateToPhones}>
                      <input type="hidden" name="id" value={u.id} />
                      <ConfirmButton className="btn" title={`Send update ${u.appVersion} to phones?`} message="Everyone with the app gets these screens the next time they open it." confirmLabel="Send to phones">Send to phones</ConfirmButton>
                    </form>
                  )}
                  {!u.isLive && (
                    <form action={removeUpdate}>
                      <input type="hidden" name="id" value={u.id} />
                      <ConfirmButton title="Remove this entry?" message="Its files are deleted from the server. You cannot send it again afterwards." confirmLabel="Remove">Remove</ConfirmButton>
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
