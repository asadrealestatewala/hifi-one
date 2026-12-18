"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// One email's content in the Mailbox. The designed (HTML) version is shown in a sandboxed frame: no scripts can run in it
// (no allow-scripts), forms cannot send, and links open in a new tab. The frame shares the page's origin only so the page
// can measure its height; without scripts the email itself cannot use that. The HTML was already cleaned on the server
// (src/lib/mail-html.ts), and the app's Content-Security-Policy also applies inside the frame.
export function MailBody({ html, text, heldImages, showImagesHref }: { html: string | null; text: string; heldImages: number; showImagesHref: string | null }) {
  const [plain, setPlain] = useState(!html);
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(160);

  const measure = useCallback(() => {
    const doc = frame.current?.contentDocument;
    if (!doc?.documentElement) return;
    setHeight(Math.min(Math.max(doc.documentElement.scrollHeight, doc.body?.scrollHeight ?? 0, 60) + 4, 20_000));
  }, []);

  useEffect(() => {
    if (plain) return;
    const el = frame.current;
    if (!el) return;
    let observer: ResizeObserver | null = null;
    const onLoad = () => {
      measure();
      const body = el.contentDocument?.body;
      if (body && typeof ResizeObserver !== "undefined") {
        observer?.disconnect();
        observer = new ResizeObserver(measure);
        observer.observe(body);
      }
    };
    el.addEventListener("load", onLoad);
    if (el.contentDocument?.readyState === "complete") onLoad();
    return () => { el.removeEventListener("load", onLoad); observer?.disconnect(); };
  }, [plain, html, measure]);

  return (
    <div className="space-y-2">
      {html && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          {!plain && heldImages > 0 && showImagesHref && (
            <span className="inline-flex flex-wrap items-center gap-2 rounded-lg bg-hover px-2 py-1">
              {heldImages === 1 ? "1 picture from the sender's servers is hidden" : `${heldImages} pictures from the sender's servers are hidden`} to protect your privacy.
              <a className="font-medium text-primary underline" href={showImagesHref}>Show pictures</a>
            </span>
          )}
          <button type="button" className="underline hover:text-foreground" onClick={() => setPlain((p) => !p)}>{plain ? "Show as designed" : "Show plain text"}</button>
        </div>
      )}
      {plain || !html ? (
        <div className="whitespace-pre-wrap break-words text-sm">{text || <span className="text-muted">(no text)</span>}</div>
      ) : (
        <iframe
          ref={frame}
          title="Email content"
          srcDoc={html}
          sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="no-referrer"
          className="block w-full rounded-lg border border-border bg-white"
          style={{ height }}
        />
      )}
    </div>
  );
}
