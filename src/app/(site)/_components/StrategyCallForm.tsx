"use client";

import { useState } from "react";
import { trackLead } from "@/lib/google-tag-events";
import { readFirstTouch } from "./FirstTouch";
import { Icon } from "./Icon";

type Status = { kind: "idle" } | { kind: "sending" } | { kind: "sent" } | { kind: "error"; message: string; field?: string };

const TOPIC = "Strategy call with Asad";

// Short "Book a strategy call" form on /site/asad. Posts to /api/site/contact like the main contact form, so it becomes a CRM lead
// (source "Company website (contact form)") and, when discovery calls are on, the lead is emailed a link to pick a call slot.
export function StrategyCallForm() {
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const url = new URL(window.location.href);
    const first = readFirstTouch();
    let timezone = "";
    try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? ""; } catch { /* unknown */ }
    const body = {
      ...data, topic: TOPIC, page_url: url.toString(),
      utm_source: url.searchParams.get("utm_source") ?? "website", utm_medium: url.searchParams.get("utm_medium") ?? "consultant-page", utm_campaign: url.searchParams.get("utm_campaign") ?? "asad",
      first_referrer: first?.r ?? "", first_landing_url: first?.l ?? "", first_utm_source: first?.s ?? "", first_utm_medium: first?.m ?? "", first_utm_campaign: first?.c ?? "", timezone,
    };
    setStatus({ kind: "sending" });
    try {
      const res = await fetch("/api/site/contact", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const out = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; field?: string };
      if (res.ok && out.ok) {
        setStatus({ kind: "sent" });
        trackLead("contact", TOPIC);
        form.reset();
        return;
      }
      setStatus({ kind: "error", message: out.error ?? "Your request could not be sent. Please try again, or email hello@hifimarketing.co.", field: out.field });
      if (out.field) form.querySelector<HTMLElement>(`[name="${out.field}"]`)?.focus();
    } catch {
      setStatus({ kind: "error", message: "We could not reach the server. Check your connection and try again, or email hello@hifimarketing.co." });
    }
  }

  if (status.kind === "sent") {
    return (
      <div className="hs-success" role="status">
        <div className="hs-ok"><Icon name="check" size={30} /></div>
        <h3>Thanks, your request is in</h3>
        <p>Check your inbox for a link to pick a time for your strategy call. We usually reply within one working day.</p>
      </div>
    );
  }

  const err = status.kind === "error" ? status : null;
  const invalid = (f: string) => (err?.field === f ? true : undefined);

  return (
    <form className="hs-form" onSubmit={submit} aria-describedby={err ? "call-error" : undefined}>
      <div className="hs-form-row">
        <div className="hs-field">
          <label htmlFor="s-name">Your name</label>
          <input id="s-name" name="name" className="hs-input" required minLength={2} maxLength={120} autoComplete="name" aria-invalid={invalid("name")} />
        </div>
        <div className="hs-field">
          <label htmlFor="s-email">Work email</label>
          <input id="s-email" name="email" type="email" className="hs-input" required maxLength={200} autoComplete="email" aria-invalid={invalid("email")} />
        </div>
      </div>
      <div className="hs-form-row">
        <div className="hs-field">
          <label htmlFor="s-company">Company <span className="opt">(optional)</span></label>
          <input id="s-company" name="company" className="hs-input" maxLength={160} autoComplete="organization" />
        </div>
        <div className="hs-field">
          <label htmlFor="s-phone">Phone or WhatsApp <span className="opt">(optional)</span></label>
          <input id="s-phone" name="phone" type="tel" className="hs-input" maxLength={40} autoComplete="tel" aria-invalid={invalid("phone")} />
        </div>
      </div>
      <div className="hs-field">
        <label htmlFor="s-message">What do you want to grow?</label>
        <textarea id="s-message" name="message" className="hs-input" required minLength={5} maxLength={2000} rows={3} placeholder="For example: more qualified leads, a new market launch, a better sales funnel" aria-invalid={invalid("message")} />
      </div>
      <div className="hs-trap" aria-hidden="true">
        <label htmlFor="s-website">Leave this empty</label>
        <input id="s-website" name="website_url" tabIndex={-1} autoComplete="off" />
      </div>
      {err && <p id="call-error" className="hs-alert hs-alert-error" role="alert">{err.message}</p>}
      <button type="submit" className="hs-btn" disabled={status.kind === "sending"}>
        {status.kind === "sending" ? "Sending…" : <>Book my strategy call <Icon name="arrow" size={16} /></>}
      </button>
      <p className="hs-hint">Free, 30 minutes, no obligation. We use your details only to arrange the call.</p>
    </form>
  );
}
