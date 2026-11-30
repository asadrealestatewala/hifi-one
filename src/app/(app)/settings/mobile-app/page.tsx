import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { listReleases, releasePath, sizeMb } from "@/lib/app-releases";
import { resolveApkSource } from "@/lib/mobile-app";
import { Badge, Empty, Notice, PageHeader, SubmitButton } from "@/components/ui";
import ConfirmButton from "@/components/ui/ConfirmButton";
import fs from "node:fs";
import { makeReleaseCurrent, removeRelease, saveReleaseNotes } from "./actions";
import UploadRelease from "./UploadRelease";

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
  const uploaders = await db.user.findMany({ where: { organizationId: user.organizationId, id: { in: [...new Set(releases.map((r) => r.uploadedById))] } }, select: { id: true, name: true } });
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
    </div>
  );
}
