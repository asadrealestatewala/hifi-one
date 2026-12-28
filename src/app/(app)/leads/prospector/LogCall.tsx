"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import Icon from "@/components/shell/Icon";
import { logCallAction, type CallState } from "./actions";

type Country = { code: string; label: string };
const FIELDS = ["business", "contactName", "phone", "outcome"];

function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      {children}
      {error ? <p id={`${id}-err`} role="alert" className="mt-1 text-xs text-brand">{error}</p> : hint ? <p id={`${id}-hint`} className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

// One picked-up call, recorded in one step. Sent from onSubmit (not a form action) so a refused save keeps what was typed.
function CallForm({ countries, defaultCountry, onDone, onClose }: { countries: Country[]; defaultCountry: string; onDone: (message: string) => void; onClose: () => void }) {
  const [state, action, pending] = useActionState<CallState, FormData>(logCallAction, {});
  const first = useRef<HTMLInputElement>(null);
  const err = (f: string) => (state.error && (state.field === f || (f === "business" && state.field === "name")) ? state.error : undefined);
  const general = state.error && !FIELDS.includes(state.field ?? "") && state.field !== "name" ? state.error : undefined;
  const v = state.values ?? {};
  useEffect(() => { first.current?.focus(); }, []);
  useEffect(() => { if (state.ok && state.message) onDone(state.message); }, [state, onDone]);
  return (
    <form onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); startTransition(() => action(data)); }} noValidate className="space-y-3 p-4" aria-label="Log a call">
      <p className="text-sm text-muted">Only for a call that was picked up. If nobody answered, there is nothing to log.</p>
      <Field id="lc-business" label="Business name" error={err("business")}>
        <input ref={first} id="lc-business" name="business" defaultValue={v.business} required maxLength={160} autoComplete="off" className="input" aria-invalid={Boolean(err("business"))} aria-describedby={err("business") ? "lc-business-err" : undefined} />
      </Field>
      <Field id="lc-contact" label="Person you spoke to" error={err("contactName")}>
        <input id="lc-contact" name="contactName" defaultValue={v.contactName} required maxLength={120} autoComplete="off" className="input" aria-invalid={Boolean(err("contactName"))} aria-describedby={err("contactName") ? "lc-contact-err" : undefined} />
      </Field>
      <Field id="lc-phone" label="Number you called" error={err("phone")} hint="A number already in the CRM cannot be logged again.">
        <div className="flex gap-2">
          <select name="country" defaultValue={v.country || defaultCountry} aria-label="Country code" className="input !w-[9.5rem] shrink-0">
            {countries.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
          </select>
          <input id="lc-phone" name="phone" defaultValue={v.phone} type="tel" inputMode="tel" autoComplete="off" maxLength={40} placeholder="0300 1234567" className="input min-w-0 flex-1" aria-invalid={Boolean(err("phone"))} aria-describedby={err("phone") ? "lc-phone-err" : "lc-phone-hint"} />
        </div>
      </Field>
      <fieldset>
        <legend className="label">What did they say?</legend>
        <div className="grid grid-cols-2 gap-2">
          {([["INTERESTED", "Interested", "Becomes your lead now"], ["NOT_INTERESTED", "Not interested", "Kept as a closed prospect"]] as const).map(([k, l, h]) => (
            <label key={k} className="flex cursor-pointer flex-col rounded-lg border border-border p-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand/5">
              <span className="flex items-center gap-2 font-medium"><input type="radio" name="outcome" value={k} defaultChecked={v.outcome === k} required /> {l}</span>
              <span className="mt-1 text-xs text-muted">{h}</span>
            </label>
          ))}
        </div>
        {err("outcome") && <p role="alert" className="mt-1 text-xs text-brand">{err("outcome")}</p>}
      </fieldset>
      <Field id="lc-note" label="Note (optional)">
        <textarea id="lc-note" name="note" defaultValue={v.note} rows={2} maxLength={1000} placeholder="What they need, when to follow up" className="input" />
      </Field>
      {general && <p role="alert" className="rounded-lg bg-brand/10 px-3 py-2 text-sm text-brand">{general}</p>}
      <div className="flex items-center justify-end gap-2 pt-1">
        <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn" disabled={pending} aria-disabled={pending}>{pending ? "Checking and saving…" : "Log call"}</button>
      </div>
    </form>
  );
}

// "Log a call" for office agents: each picked-up call counts once towards the day's connected calls.
export default function LogCall({ countries, defaultCountry }: { countries: Country[]; defaultCountry: string }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [open]);
  return (
    <div className="space-y-2">
      <button type="button" className="btn inline-flex items-center gap-1.5" onClick={() => { setDone(null); setOpen(true); }}><Icon name="plus" /> Log a call</button>
      {done && <p role="status" className="rounded-lg bg-success/10 px-3 py-2 text-sm text-success">{done}</p>}
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="Log a call">
          <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="absolute inset-0 bg-black/40" />
          <div className="relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-background shadow-2xl sm:rounded-2xl">
            <header className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-surface px-4 py-3">
              <h2 className="text-lg font-semibold tracking-tight">Log a call</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-lg p-1.5 text-muted hover:bg-hover hover:text-foreground"><Icon name="close" /></button>
            </header>
            <CallForm countries={countries} defaultCountry={defaultCountry} onClose={() => setOpen(false)} onDone={(m) => { setDone(m); setOpen(false); }} />
          </div>
        </div>
      )}
    </div>
  );
}
