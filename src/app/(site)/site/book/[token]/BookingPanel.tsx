"use client";

import { useEffect, useMemo, useState } from "react";
import { fitsClientDay, validTimezone, wallClock } from "@/lib/discovery-time";

type View = {
  token: string; leadFirstName: string; leadName: string; leadEmail: string; company: string | null; defaultTimezone: string; companyTimezone: string;
  host: { name: string; title: string; photoUrl: string | null }; brand: string;
  active: { id: string; startsAt: string; durationMin: number; clientTimezone: string; joinUrl: string | null } | null;
  slots: Record<number, string[]>; closed: string | null; clientEarliest: string; clientLatest: string;
};

const ZONES = [
  "Europe/London", "Europe/Dublin", "Europe/Paris", "Europe/Berlin", "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "America/Toronto",
  "Asia/Dubai", "Asia/Riyadh", "Asia/Karachi", "Asia/Kolkata", "Asia/Singapore", "Australia/Sydney",
];
const KINDS = [
  { min: 15, title: "15 min", badge: "Quick intro", text: "Short on time? Meet us, tell us your goal, and see if we are a fit." },
  { min: 30, title: "30 min", badge: "Most popular", text: "A live look at your brand, examples of our work and a growth plan." },
];

const zoneName = (tz: string) => (tz.split("/").pop() ?? tz).replace(/_/g, " ");
const fmtTime = (iso: string, tz: string) => new Date(iso).toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" });
const fmtDay = (iso: string, tz: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short" });
const fmtLong = (iso: string, tz: string) => new Date(iso).toLocaleString("en-GB", { timeZone: tz, weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true });

function googleLink(title: string, startIso: string, min: number, details: string) {
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const s = new Date(startIso);
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${f(s)}/${f(new Date(s.getTime() + min * 60_000))}&details=${encodeURIComponent(details)}`;
}
function icsHref(title: string, startIso: string, min: number, url: string) {
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const s = new Date(startIso);
  const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Hifi One//Discovery calls//EN", "BEGIN:VEVENT", `UID:${startIso}-${Math.random().toString(36).slice(2)}@hifi-one`, `DTSTAMP:${f(new Date())}`,
    `DTSTART:${f(s)}`, `DTEND:${f(new Date(s.getTime() + min * 60_000))}`, `SUMMARY:${title}`, `DESCRIPTION:Join: ${url}`, `LOCATION:${url}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(body)}`;
}

export default function BookingPanel({ view, confirmUnsubscribe, unsubscribed }: { view: View; confirmUnsubscribe: boolean; unsubscribed: boolean }) {
  const [tz, setTz] = useState(view.active?.clientTimezone ?? view.defaultTimezone);
  const [kind, setKind] = useState(30);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [whatsapp, setWhatsapp] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [booked, setBooked] = useState(view.active ? { startsAt: view.active.startsAt, durationMin: view.active.durationMin, joinUrl: view.active.joinUrl } : null);
  const [changing, setChanging] = useState(false);
  const [cancelled, setCancelled] = useState(false);

  // The browser's own time zone is the best guess of where the Client is, unless they already booked in another
  useEffect(() => {
    if (view.active) return;
    const own = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (validTimezone(own)) setTz(own);
  }, [view.active]);

  const zones = useMemo(() => [...new Set([tz, view.defaultTimezone, ...ZONES])].filter(validTimezone), [tz, view.defaultTimezone]);
  const slots = useMemo(() => (view.slots[kind] ?? []).filter((s) => fitsClientDay(s, kind, tz, view.clientEarliest, view.clientLatest)), [view, kind, tz]);
  const days = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const s of slots) { const d = wallClock(new Date(s), tz).date; m.set(d, [...(m.get(d) ?? []), s]); }
    return [...m.entries()].slice(0, 7);
  }, [slots, tz]);
  const current = days.find(([d]) => d === day) ?? days[0];
  const title = `${view.brand}: discovery call with ${view.host.name}`;

  async function submit() {
    if (!slot) return;
    setBusy(true); setError(null);
    try {
      const r = await fetch(`/api/site/discovery/book/${view.token}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ startsAt: slot, durationMin: kind, timezone: tz, note, whatsapp }) });
      const j = await r.json().catch(() => ({ ok: false, error: "Something went wrong. Please try again." }));
      if (!j.ok) { setError(j.error); if (r.status === 409) setSlot(null); return; }
      setBooked({ startsAt: j.startsAt, durationMin: kind, joinUrl: j.joinUrl }); setChanging(false); setCancelled(false);
    } catch { setError("We could not reach the server. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  async function cancel() {
    if (!window.confirm("Cancel your discovery call?")) return;
    setBusy(true); setError(null);
    try {
      const r = await fetch(`/api/site/discovery/book/${view.token}`, { method: "DELETE" });
      const j = await r.json().catch(() => ({ ok: false, error: "Something went wrong." }));
      if (!j.ok) { setError(j.error); return; }
      setBooked(null); setCancelled(true);
    } finally { setBusy(false); }
  }

  if (unsubscribed) return <div className="hs-bk-done"><h2>You&apos;re unsubscribed</h2><p>We won&apos;t email you about a discovery call again. If you change your mind, reply to any of our emails or use our contact page.</p></div>;
  if (confirmUnsubscribe) return (
    <form className="hs-bk-done" method="post" action={`/api/site/discovery/u/${view.token}`}>
      <h2>Stop these emails?</h2>
      <p>We&apos;ll stop emailing {view.leadEmail} about a discovery call.</p>
      <div className="hs-bk-row"><button className="hs-btn" type="submit">Unsubscribe</button><a className="hs-btn hs-btn-ghost" href={`/site/book/${view.token}`}>Keep me subscribed</a></div>
    </form>
  );
  if (view.closed) return <div className="hs-bk-done"><h2>This link is closed</h2><p>{view.closed} You can still reach us from our contact page.</p></div>;

  if (booked && !changing) return (
    <div className="hs-bk-done">
      <div className="hs-bk-check" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg></div>
      <h2>You&apos;re booked, {view.leadFirstName}</h2>
      <p className="hs-bk-when">{booked.durationMin}-minute call, {fmtLong(booked.startsAt, tz)} ({zoneName(tz)} time), with {view.host.name}.</p>
      <p>The calendar invite and video link are on their way to {view.leadEmail}. We&apos;ll remind you a day before and an hour before.</p>
      {booked.joinUrl ? <p className="hs-bk-join">Video link: <a href={booked.joinUrl}>{booked.joinUrl}</a></p> : null}
      <div className="hs-bk-row">
        <a className="hs-btn hs-btn-ghost hs-btn-sm" href={googleLink(title, booked.startsAt, booked.durationMin, booked.joinUrl ? `Join: ${booked.joinUrl}` : "")} target="_blank" rel="noopener noreferrer">Add to Google Calendar</a>
        <a className="hs-btn hs-btn-ghost hs-btn-sm" href={icsHref(title, booked.startsAt, booked.durationMin, booked.joinUrl ?? "")} download="discovery-call.ics">Add to Outlook or Apple</a>
        <button className="hs-btn hs-btn-ghost hs-btn-sm" type="button" onClick={() => { setChanging(true); setSlot(null); }} disabled={busy}>Change time</button>
        <button className="hs-btn hs-btn-ghost hs-btn-sm hs-bk-danger" type="button" onClick={cancel} disabled={busy}>{busy ? "Cancelling…" : "Cancel the call"}</button>
      </div>
      {error ? <p className="hs-bk-error" role="alert">{error}</p> : null}
    </div>
  );

  return (
    <div className="hs-bk-steps">
      {cancelled ? <p className="hs-bk-note" role="status">Your call was cancelled. Pick another time below whenever suits you.</p> : null}
      {changing ? <p className="hs-bk-note">Choose a new time. Your current booking stays until you confirm the new one.</p> : null}
      <fieldset>
        <legend>How much time do you have?</legend>
        <div className="hs-bk-kinds">
          {KINDS.map((k) => (
            <button key={k.min} type="button" aria-pressed={kind === k.min} className={kind === k.min ? "on" : ""} onClick={() => { setKind(k.min); setSlot(null); }}>
              <span className="hs-bk-kind-top"><b>{k.title}</b><em className={k.min === 30 ? "hot" : ""}>{k.badge}</em></span>
              <span className="hs-bk-kind-text">{k.text}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <div className="hs-bk-head">
          <legend>Pick a day</legend>
          <label>Time zone{" "}
            <select value={tz} onChange={(e) => { setTz(e.target.value); setSlot(null); setDay(null); }}>
              {zones.map((z) => <option key={z} value={z}>{zoneName(z)}</option>)}
            </select>
          </label>
        </div>
        {days.length === 0 ? (
          <p className="hs-bk-empty">There are no {kind}-minute times inside your working day in the next two weeks. Try {kind === 30 ? "the 15-minute intro" : "another time zone"}, or simply reply to our email and we&apos;ll find a time together.</p>
        ) : (
          <div className="hs-bk-days">
            {days.map(([d, list]) => (
              <button key={d} type="button" aria-pressed={current?.[0] === d} className={current?.[0] === d ? "on" : ""} onClick={() => { setDay(d); setSlot(null); }}>
                <span>{fmtDay(list[0], tz).split(" ")[0]}</span><b>{fmtDay(list[0], tz).split(" ").slice(1).join(" ")}</b><small>{list.length} {list.length === 1 ? "time" : "times"}</small>
              </button>
            ))}
          </div>
        )}
      </fieldset>
      {current ? (
        <fieldset>
          <legend>Pick a time <span className="hs-bk-sub">({zoneName(tz)} time)</span></legend>
          <div className="hs-bk-times">
            {current[1].map((s) => <button key={s} type="button" aria-pressed={slot === s} className={slot === s ? "on" : ""} onClick={() => setSlot(s)}>{fmtTime(s, tz)}</button>)}
          </div>
        </fieldset>
      ) : null}
      {slot ? (
        <div className="hs-bk-confirm">
          <div className="hs-bk-fields">
            <label>Name<input value={view.leadName} readOnly /></label>
            <label>Email<input value={view.leadEmail} readOnly /></label>
            <label>WhatsApp (optional)<input value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} inputMode="tel" placeholder="+44 7700 900000" maxLength={30} /></label>
          </div>
          <label className="hs-bk-notefield">Anything we should know before the call? (optional)<textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} /></label>
          <div className="hs-bk-row hs-bk-submit">
            <b>{kind}-minute call, {fmtLong(slot, tz)}</b>
            <button className="hs-btn" type="button" onClick={submit} disabled={busy}>{busy ? "Booking…" : changing ? "Move my call" : "Book my free call"}</button>
          </div>
        </div>
      ) : null}
      {error ? <p className="hs-bk-error" role="alert">{error}</p> : null}
      <p className="hs-bk-trust">Free, no obligation · Video link and calendar invite by email · Reschedule anytime{changing ? null : <> · <a href={`/site/book/${view.token}?unsubscribe=1`}>Not interested?</a></>}</p>
    </div>
  );
}
