"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

// Uploads a new app file in 8 MB pieces (under the web server's request limit), one after another, with a progress bar.
// A piece that fails is tried again up to three times; the server ignores a piece it already has.
const PIECE = 8 * 1024 * 1024;

export default function UploadRelease({ suggestedVersion }: { suggestedVersion: string }) {
  const router = useRouter();
  const uid = useId();
  const [file, setFile] = useState<File | null>(null);
  const [version, setVersion] = useState(suggestedVersion);
  const [notes, setNotes] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");

  const readError = async (res: Response) => ((await res.json().catch(() => ({}))) as { error?: string }).error ?? `The server answered ${res.status}.`;

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setOk("");
    if (!file) return setError("Choose the app file (.apk) to upload.");
    if (!/\.apk$/i.test(file.name)) return setError("Choose an Android app file that ends in .apk.");
    setProgress(0);
    try {
      const start = await fetch("/api/app-releases", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ version, notes, size: file.size }) });
      if (!start.ok) throw new Error(await readError(start));
      const { releaseId } = (await start.json()) as { releaseId: string };
      const pieces = Math.ceil(file.size / PIECE);
      for (let seq = 0; seq < pieces; seq++) {
        const blob = file.slice(seq * PIECE, Math.min(file.size, (seq + 1) * PIECE));
        let res: Response | null = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          res = await fetch(`/api/app-releases/${releaseId}?seq=${seq}`, { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: blob }).catch(() => null);
          if (res?.ok) break;
          if (res && res.status < 500) break;
        }
        if (!res?.ok) throw new Error(res ? await readError(res) : "The connection dropped. Check your internet and try again.");
        setProgress(Math.round(((seq + 1) / pieces) * 100));
      }
      const fin = await fetch(`/api/app-releases/${releaseId}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "finish" }) });
      if (!fin.ok) throw new Error(await readError(fin));
      const r = (await fin.json()) as { version: string; current: boolean };
      setOk(r.current ? `Version ${r.version} is uploaded and the website now offers it.` : `Version ${r.version} is uploaded. Choose "Offer on website" below when you want people to get it.`);
      setFile(null);
      setNotes("");
      (e.target as HTMLFormElement).reset();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The upload failed. Try again.");
    } finally {
      setProgress(null);
    }
  }

  const busy = progress !== null;
  return (
    <form onSubmit={upload} className="card space-y-3" aria-label="Upload a new version">
      <h2 className="font-semibold">Upload a new version</h2>
      {error && <p role="alert" className="rounded-lg bg-brand/10 px-3 py-2 text-sm text-brand">{error}</p>}
      {ok && <p className="rounded-lg bg-success/10 px-3 py-2 text-sm text-success">{ok}</p>}
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
        <div>
          <label className="label" htmlFor={`${uid}-f`}>App file (.apk)</label>
          <input id={`${uid}-f`} type="file" accept=".apk,application/vnd.android.package-archive" required disabled={busy} onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="input" />
        </div>
        <div>
          <label className="label" htmlFor={`${uid}-v`}>Version</label>
          <input id={`${uid}-v`} value={version} onChange={(e) => setVersion(e.target.value)} required disabled={busy} pattern="\d{1,3}(\.\d{1,3}){1,3}" placeholder="0.2.0" className="input font-mono" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor={`${uid}-n`}>What&apos;s new (shown on the download page)</label>
        <textarea id={`${uid}-n`} value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={2000} disabled={busy} placeholder="One change per line" className="input" />
      </div>
      {busy && (
        <div role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} className="h-2 overflow-hidden rounded-full bg-hover">
          <div className="h-full bg-primary transition-[width]" style={{ width: `${progress}%` }} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn" disabled={busy}>{busy ? `Uploading… ${progress}%` : "Upload"}</button>
        <p className="text-xs text-muted">The first version you upload goes live straight away. After that, a new upload waits until you choose to offer it.</p>
      </div>
    </form>
  );
}
