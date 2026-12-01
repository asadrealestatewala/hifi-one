"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

// Uploads a screens package (.zip made by `node scripts/pack-app-update.mjs`). It is kept, not sent to phones, until someone chooses "Send to phones".
export default function UploadUpdate() {
  const router = useRouter();
  const uid = useId();
  const [file, setFile] = useState<File | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setOk("");
    if (!file || !/\.zip$/i.test(file.name)) return setError("Choose the update package, a file that ends in .zip.");
    setBusy(true);
    try {
      const res = await fetch("/api/app-updates/upload", { method: "POST", headers: { "content-type": "application/zip", "x-notes": encodeURIComponent(notes) }, body: file }).catch(() => null);
      if (!res) throw new Error("The connection dropped. Check your internet and try again.");
      const b = (await res.json().catch(() => ({}))) as { error?: string; appVersion?: string };
      if (!res.ok) throw new Error(b.error ?? `The server answered ${res.status}.`);
      setOk(`Update ${b.appVersion} is uploaded. Choose "Send to phones" below when you want people to get it.`);
      setFile(null);
      setNotes("");
      (e.target as HTMLFormElement).reset();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The upload failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={upload} className="space-y-3" aria-label="Upload an automatic update">
      {error && <p role="alert" className="rounded-lg bg-brand/10 px-3 py-2 text-sm text-brand">{error}</p>}
      {ok && <p className="rounded-lg bg-success/10 px-3 py-2 text-sm text-success">{ok}</p>}
      <div>
        <label className="label" htmlFor={`${uid}-f`}>Update package (.zip)</label>
        <input id={`${uid}-f`} type="file" accept=".zip,application/zip" required disabled={busy} onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="input" />
      </div>
      <div>
        <label className="label" htmlFor={`${uid}-n`}>What&apos;s new</label>
        <textarea id={`${uid}-n`} value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={2000} disabled={busy} placeholder="One change per line" className="input" />
      </div>
      <button type="submit" className="btn" disabled={busy}>{busy ? "Uploading…" : "Upload update"}</button>
    </form>
  );
}
