"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { googleTagSrc } from "@/lib/google-tag";
import {
  CONSENT_REGIONS, OPEN_SETTINGS_EVENT, mayLoadTag, needsConsent, readConsent, showBanner, writeConsent, type ConsentChoice,
} from "@/lib/site-consent";

type TagWindow = Window & { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void; __hsTagLoaded?: boolean };

const DENIED = { analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" } as const;
const GRANTED = { analytics_storage: "granted", ad_storage: "granted", ad_user_data: "granted", ad_personalization: "granted" } as const;

function ensureGtag(w: TagWindow) {
  w.dataLayer = w.dataLayer || [];
  if (!w.gtag) {
    // gtag.js and Tag Manager read the "arguments" object itself, so this cannot be an arrow function with rest parameters.
    // eslint-disable-next-line prefer-rest-params
    w.gtag = function gtag() { w.dataLayer!.push(arguments); };
    // Cookies stay off in the UK, the EEA and Switzerland until the visitor accepts, even if the time zone guess was wrong.
    w.gtag("consent", "default", { ...DENIED, region: CONSENT_REGIONS, wait_for_update: 500 });
  }
}

function loadTag(id: string, granted: boolean) {
  const w = window as TagWindow;
  ensureGtag(w);
  if (granted) w.gtag!("consent", "update", GRANTED);
  if (w.__hsTagLoaded) return;
  w.__hsTagLoaded = true;
  w.gtag!("js", new Date());
  const s = document.createElement("script");
  s.async = true;
  s.src = googleTagSrc(id);
  document.head.appendChild(s);
}

/** "Cookie settings" in the footer: reopens the banner so any visitor can change their choice. */
export function CookieSettingsLink() {
  return (
    <button type="button" className="hs-linkbtn" onClick={() => window.dispatchEvent(new Event(OPEN_SETTINGS_EVENT))}>
      Cookie settings
    </button>
  );
}

export function CookieConsent({ tagId }: { tagId: string | null }) {
  const [open, setOpen] = useState(false);
  const acceptRef = useRef<HTMLButtonElement>(null);
  const reopened = useRef(false);

  useEffect(() => {
    let choice: ConsentChoice | null = null;
    let asks = true;
    try {
      choice = readConsent(window.localStorage);
      asks = needsConsent(Intl.DateTimeFormat().resolvedOptions().timeZone, window.location.pathname);
    } catch { /* storage or Intl blocked: ask */ }
    if (tagId && mayLoadTag(choice, asks)) loadTag(tagId, choice === "granted");
    setOpen(showBanner(choice, asks));
    const reopen = () => { reopened.current = true; setOpen(true); };
    window.addEventListener(OPEN_SETTINGS_EVENT, reopen);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, reopen);
  }, [tagId]);

  // Focus moves to the banner only when the visitor opened it from the footer, never on page load.
  useEffect(() => { if (open && reopened.current) acceptRef.current?.focus({ preventScroll: true }); }, [open]);

  const choose = useCallback((v: ConsentChoice) => {
    let store: Storage | undefined;
    try { store = window.localStorage; } catch { /* blocked */ }
    writeConsent(store, v);
    const w = window as TagWindow;
    if (v === "granted" && tagId) loadTag(tagId, true);
    // A visitor who rejects after accepting: cookies stop now, and the tag is not loaded on later pages.
    else if (v === "denied" && w.gtag) w.gtag("consent", "update", DENIED);
    setOpen(false);
  }, [tagId]);

  if (!open) return null;
  return (
    <section className="hs-consent" role="region" aria-label="Cookie choice">
      <div className="hs-consent-text">
        <h2>Cookies on this website</h2>
        <p>
          We would like to use Google Analytics and Google&rsquo;s advertising measurement to see how visitors find us and which pages help them.
          These set cookies in your browser. We only use them if you accept. <Link href="/site/privacy#cookies">How we use cookies</Link>
        </p>
      </div>
      <div className="hs-consent-actions">
        <button type="button" className="hs-btn hs-btn-sm hs-btn-ghost" onClick={() => choose("denied")}>Reject</button>
        <button type="button" ref={acceptRef} className="hs-btn hs-btn-sm hs-btn-ghost" onClick={() => choose("granted")}>Accept</button>
      </div>
    </section>
  );
}
