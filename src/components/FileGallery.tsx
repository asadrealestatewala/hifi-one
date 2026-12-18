"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

export type GalleryFile = {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  href: string; // signed inline link (opens in the browser's own viewer)
  downloadHref: string; // the same link with &dl=1 (saves the file)
  note?: string; // small extra line under the name (virus check, expiry, HR status)
  actions?: ReactNode; // server forms (Remove, Verify, Reject) rendered by FilesPanel
};

const kb = (n: number) => (n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const kind = (t: string) => (t.startsWith("image/") && t !== "image/svg+xml" ? "image" : t.startsWith("video/") ? "video" : t === "application/pdf" ? "pdf" : "other");
const ext = (name: string) => { const i = name.lastIndexOf("."); return i > 0 ? name.slice(i + 1).toUpperCase().slice(0, 5) : "FILE"; };

// Files as a grid of previews. Clicking one opens a full-screen viewer with Previous and Next, so a whole carousel can be
// looked through without opening tabs. Downloads use the same signed links as the list layout.
export default function FileGallery({ files, label = "Files" }: { files: GalleryFile[]; label?: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const show = (i: number, el: HTMLElement) => { opener.current = el; setOpen(i); };
  const close = useCallback(() => { setOpen(null); setTimeout(() => opener.current?.focus(), 0); }, []);
  return (
    <>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label={label}>
        {files.map((f, i) => (
          <li key={f.id} className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-surface">
            <button type="button" onClick={(e) => show(i, e.currentTarget)} aria-label={`View ${f.filename}`} title={f.filename}
              className="group relative block aspect-[4/5] w-full overflow-hidden bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <Thumb f={f} />
              <span className="absolute left-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white">{i + 1}</span>
            </button>
            <div className="min-w-0 space-y-1 p-2">
              <p className="truncate text-xs font-medium" title={f.filename}>{f.filename}</p>
              <p className="truncate text-[11px] text-muted">{kb(f.size)}{f.note ? ` · ${f.note}` : ""}</p>
              <div className="flex flex-wrap items-center gap-1 [&_button]:!px-2 [&_button]:!py-1 [&_button]:text-xs">
                <a href={f.downloadHref} download={f.filename} className="btn-ghost !px-2 !py-1 text-xs">Download</a>
                {f.actions}
              </div>
            </div>
          </li>
        ))}
      </ul>
      {open !== null && files[open] && <Viewer files={files} index={open} onIndex={setOpen} onClose={close} />}
    </>
  );
}

function Thumb({ f }: { f: GalleryFile }) {
  const k = kind(f.contentType);
  // eslint-disable-next-line @next/next/no-img-element -- signed, private, short-lived links: nothing for next/image to cache
  if (k === "image") return <img src={f.href} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-[1.02] motion-reduce:transition-none" />;
  if (k === "video") return (
    <>
      <video src={`${f.href}#t=0.5`} preload="metadata" muted playsInline className="h-full w-full object-cover" />
      <span aria-hidden className="absolute inset-0 flex items-center justify-center"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white">▶</span></span>
      <span className="absolute bottom-2 right-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white">Video</span>
    </>
  );
  return (
    <span className="flex h-full w-full flex-col items-center justify-center gap-2 text-muted">
      <span className={`rounded-lg border px-2.5 py-1.5 text-sm font-semibold ${k === "pdf" ? "border-brand/30 bg-brand/10 text-brand" : "border-primary/30 bg-primary/10 text-primary"}`}>{ext(f.filename)}</span>
      <span className="text-[11px]">Click to view</span>
    </span>
  );
}

function Viewer({ files, index, onIndex, onClose }: { files: GalleryFile[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const f = files[index];
  const n = files.length;
  const go = useCallback((d: number) => onIndex((index + d + n) % n), [index, n, onIndex]);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    box.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => { document.body.style.overflow = prev; };
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); onClose(); }
      else if (e.key === "ArrowRight" && n > 1) go(1);
      else if (e.key === "ArrowLeft" && n > 1) go(-1);
      else if (e.key === "Tab" && box.current) {
        // Keep focus inside the viewer
        const els = [...box.current.querySelectorAll<HTMLElement>("a[href],button:not([disabled]),video,iframe")];
        if (els.length === 0) return;
        const first = els[0], last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [go, n, onClose]);
  const k = kind(f.contentType);
  return (
    <div ref={box} role="dialog" aria-modal="true" aria-label={`${f.filename}, ${index + 1} of ${n}`} className="fixed inset-0 z-[60] flex flex-col bg-black/90 text-white [animation:fade_.15s_ease-out] motion-reduce:[animation:none]">
      <header className="flex items-center gap-3 px-4 py-3">
        <span className="shrink-0 rounded bg-white/15 px-2 py-0.5 text-xs font-medium">{index + 1} of {n}</span>
        <p className="min-w-0 flex-1 truncate text-sm font-medium" title={f.filename}>{f.filename} <span className="font-normal text-white/60">· {kb(f.size)}</span></p>
        <a href={f.href} target="_blank" rel="noopener" className="rounded-lg px-3 py-1.5 text-sm hover:bg-white/10">Open in new tab</a>
        <a href={f.downloadHref} download={f.filename} className="rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-black hover:bg-white/90">Download</a>
        <button type="button" data-autofocus onClick={onClose} aria-label="Close viewer" className="rounded-lg px-2.5 py-1.5 text-lg leading-none hover:bg-white/10">✕</button>
      </header>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-14 pb-6">
        {/* eslint-disable-next-line @next/next/no-img-element -- signed private link */}
        {k === "image" && <img key={f.id} src={f.href} alt={f.filename} className="max-h-full max-w-full rounded object-contain" />}
        {k === "video" && <video key={f.id} src={f.href} controls autoPlay playsInline className="max-h-full max-w-full rounded" />}
        {k === "pdf" && <iframe key={f.id} src={f.href} title={f.filename} className="h-full w-full max-w-4xl rounded bg-white" />}
        {k === "other" && (
          <div className="space-y-3 text-center">
            <p className="text-4xl font-semibold">{ext(f.filename)}</p>
            <p className="text-sm text-white/70">This kind of file can&apos;t be previewed here.</p>
            <a href={f.downloadHref} download={f.filename} className="inline-block rounded-lg bg-white px-4 py-2 text-sm font-medium text-black">Download {f.filename}</a>
          </div>
        )}
        {n > 1 && <>
          <button type="button" onClick={() => go(-1)} aria-label="Previous file" className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/10 px-3 py-2 text-xl hover:bg-white/20">‹</button>
          <button type="button" onClick={() => go(1)} aria-label="Next file" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/10 px-3 py-2 text-xl hover:bg-white/20">›</button>
        </>}
      </div>
      {n > 1 && (
        <nav aria-label="All files" className="flex gap-2 overflow-x-auto px-4 pb-4">
          {files.map((x, i) => (
            <button key={x.id} type="button" onClick={() => onIndex(i)} aria-label={`Show ${x.filename}`} aria-current={i === index}
              className={`h-14 w-12 shrink-0 overflow-hidden rounded border-2 ${i === index ? "border-white" : "border-transparent opacity-60 hover:opacity-100"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- signed private link */}
              {kind(x.contentType) === "image" ? <img src={x.href} alt="" loading="lazy" className="h-full w-full object-cover" /> : <span className="flex h-full w-full items-center justify-center bg-white/10 text-[9px] font-semibold">{kind(x.contentType) === "video" ? "▶" : ext(x.filename)}</span>}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
