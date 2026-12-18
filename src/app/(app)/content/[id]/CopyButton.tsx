"use client";

import { useState } from "react";

// Copies a caption (or hashtags) in one press. If the browser blocks the clipboard, the text is selected instead so Ctrl+C works.
export default function CopyButton({ text, label = "Copy", targetId }: { text: string; label?: string; targetId?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "selected">("idle");
  const selectTarget = () => {
    const el = targetId ? document.getElementById(targetId) : null;
    if (!el) return false;
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    return true;
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState(selectTarget() ? "selected" : "idle");
    }
    setTimeout(() => setState("idle"), 2000);
  };
  return (
    <button type="button" onClick={copy} disabled={!text} aria-live="polite" className="btn-ghost !px-2.5 !py-1 text-xs">
      {state === "copied" ? "Copied" : state === "selected" ? "Selected, press Ctrl+C" : label}
    </button>
  );
}
