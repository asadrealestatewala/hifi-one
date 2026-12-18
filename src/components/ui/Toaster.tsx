"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { TOAST_EVENT, TOAST_PARAM, toastMessage, type ToastDetail } from "@/lib/toast";

type Item = ToastDetail & { id: number };

const OK_MS = 4000;
const ERROR_MS = 7000;

// Shows toasts from toast() and from a ?toast=<key> left by a server redirect (the key is then removed from the address
// bar so a reload or a shared link does not show it again). Bottom centre, clear of the Ask button and, on a phone, above
// the tab bar. Success messages are announced politely; errors are announced at once.
export default function Toaster() {
  const [items, setItems] = useState<Item[]>([]);
  const next = useRef(1);
  const pathname = usePathname();
  const search = useSearchParams();

  const push = useCallback((d: ToastDetail) => {
    const id = next.current++;
    setItems((list) => [...list.slice(-2), { ...d, id }]);
    window.setTimeout(() => setItems((list) => list.filter((i) => i.id !== id)), d.kind === "error" ? ERROR_MS : OK_MS);
  }, []);

  useEffect(() => {
    const on = (e: Event) => push((e as CustomEvent<ToastDetail>).detail);
    window.addEventListener(TOAST_EVENT, on);
    return () => window.removeEventListener(TOAST_EVENT, on);
  }, [push]);

  useEffect(() => {
    const key = search.get(TOAST_PARAM);
    if (!key) return;
    const message = toastMessage(key);
    if (message) push({ message, kind: "ok" });
    const url = new URL(window.location.href);
    url.searchParams.delete(TOAST_PARAM);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, [pathname, search, push]);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(84px+env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2 px-4  md:bottom-6 print:hidden">
      <div aria-live="polite" role="status" className="sr-only">{items.filter((i) => i.kind === "ok").map((i) => i.message).join(". ")}</div>
      {items.map((i) => (
        <div
          key={i.id}
          role={i.kind === "error" ? "alert" : undefined}
          className={`pointer-events-auto flex max-w-sm items-start gap-3 rounded-xl px-4 py-3 text-sm shadow-lg [animation:pop_.18s_ease-out] ${i.kind === "error" ? "bg-danger text-white" : "bg-foreground text-background"}`}
        >
          <span aria-hidden className="mt-px font-semibold">{i.kind === "error" ? "!" : "✓"}</span>
          <span className="min-w-0 flex-1">{i.message}</span>
          <button type="button" onClick={() => setItems((list) => list.filter((x) => x.id !== i.id))} className="-mr-1 rounded px-1 opacity-70 hover:opacity-100" aria-label="Dismiss">×</button>
        </div>
      ))}
    </div>
  );
}
