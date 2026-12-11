"use client";

import { useEffect } from "react";
import { needsConsent, readConsent } from "@/lib/site-consent";

// Remembers, in this visitor's own browser only, how they first reached the website: the referring site (Google, Bing, ChatGPT,
// Perplexity...) and the first page. The contact form sends it along, so the lead says which engine and page brought them even when
// they read several pages first. Kept 90 days; nothing is sent anywhere until the visitor submits a form. See search-attribution.ts.
export const FIRST_TOUCH_KEY = "hs-first-touch";
const MAX_AGE = 90 * 86_400_000;

export type FirstTouch = { r: string; l: string; s: string; m: string; c: string; at: number };

export function readFirstTouch(): FirstTouch | null {
  try {
    const v = JSON.parse(localStorage.getItem(FIRST_TOUCH_KEY) ?? "null") as FirstTouch | null;
    return v && typeof v.at === "number" && Date.now() - v.at < MAX_AGE ? v : null;
  } catch {
    return null;
  }
}

export function FirstTouchRecorder() {
  useEffect(() => {
    try {
      // Same rule as the Google tag: where consent is needed, nothing is remembered until the visitor accepts.
      const choice = readConsent(localStorage);
      if (choice === "denied" || (!choice && needsConsent(Intl.DateTimeFormat().resolvedOptions().timeZone, window.location.pathname))) return;
      if (readFirstTouch()) return;
      const url = new URL(window.location.href);
      let ref = "";
      // Only the referring site, never its page: a search or chat page address can hold what the visitor typed
      try { const r = new URL(document.referrer); if (r.hostname !== url.hostname) ref = r.origin; } catch { /* no referrer */ }
      const q = (k: string) => (url.searchParams.get(k) ?? "").slice(0, 120);
      // The site's own buttons tag links with utm_source=website; that is not how the visitor arrived.
      const own = q("utm_source").toLowerCase() === "website";
      const v: FirstTouch = { r: ref.slice(0, 300), l: (url.origin + url.pathname + (own ? "" : url.search)).slice(0, 500), s: own ? "" : q("utm_source"), m: own ? "" : q("utm_medium"), c: own ? "" : q("utm_campaign"), at: Date.now() };
      localStorage.setItem(FIRST_TOUCH_KEY, JSON.stringify(v));
    } catch { /* storage blocked: the form still works, just without the first visit */ }
  }, []);
  return null;
}
