"use client";

import { useEffect, useRef } from "react";

// Keeps what someone types in a form for this browser tab (sessionStorage), so a reload, a failed send or a new
// version of Hifi One going live does not throw away a half-written email. Restores only into empty fields.
export function FormDraft({ storageKey, fields }: { storageKey: string; fields: string[] }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const key = `draft:${storageKey}`;
    const input = (name: string) => form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null;
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? "{}") as Record<string, string>;
      for (const name of fields) {
        const el = input(name);
        if (el && !el.value && typeof saved[name] === "string") el.value = saved[name];
      }
    } catch { /* private mode or a damaged draft: start empty */ }
    const save = () => {
      const data: Record<string, string> = {};
      for (const name of fields) { const el = input(name); if (el?.value) data[name] = el.value; }
      try { sessionStorage.setItem(key, JSON.stringify(data)); } catch { /* private mode: nothing is kept */ }
    };
    form.addEventListener("input", save);
    return () => form.removeEventListener("input", save);
  }, [storageKey, fields]);
  return <span ref={ref} hidden />;
}

// Forgets drafts once the email they belong to has been recorded in its conversation.
export function ClearFormDrafts({ storageKeys }: { storageKeys: string[] }) {
  useEffect(() => {
    try { for (const k of storageKeys) sessionStorage.removeItem(`draft:${k}`); } catch { /* nothing kept */ }
  }, [storageKeys]);
  return null;
}
