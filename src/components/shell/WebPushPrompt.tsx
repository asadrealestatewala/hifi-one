"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import Icon from "./Icon";

// Phone and browser alerts (Web Push, src/lib/web-push.ts and /api/web-push). Three pieces:
// - WebPushPrompt (in the staff shell and the client portal): in the installed app, a one-time card "Turn on alerts on this phone";
//   on an iPhone in Safari, a hint to add Hifi One to the Home Screen first (Apple allows alerts only there, iOS 16.4 or newer).
// - AlertsToggle (on the Notifications pages): this device's state with a button to turn alerts on or off.
// - Once alerts are allowed, each visit re-sends this browser's subscription, so a shared phone alerts whoever signed in last.
// Asking for permission only ever happens on a tap: Safari refuses a request that is not.

type State = "unsupported" | "needs-install" | "blocked" | "off" | "on" | "busy";
const DISMISS_KEY = "hifi.alerts.dismissed";
const INSTALL_KEY = "hifi.install.dismissed";
const SYNC_KEY = "hifi.alerts.synced";
const DAYS_30 = 30 * 24 * 60 * 60 * 1000;

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const recently = (key: string) => { try { const t = Number(localStorage.getItem(key)); return t > 0 && Date.now() - t < DAYS_30; } catch { return false; } };
const remember = (key: string) => { try { localStorage.setItem(key, String(Date.now())); } catch { /* private mode: asked again next time */ } };

function b64ToBytes(b64: string) {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function registration() {
  const existing = await navigator.serviceWorker.getRegistration("/");
  return existing ?? navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

async function send(method: "POST" | "DELETE", body: unknown) {
  const r = await fetch("/api/web-push", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
  const j = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) throw new Error(j.error || "Alerts could not be changed. Try again.");
}

// Asks the browser (on a tap), subscribes with the server's public key and saves it to the signed-in person.
async function turnOn(): Promise<State> {
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return perm === "denied" ? "blocked" : "off";
  const reg = await registration();
  await navigator.serviceWorker.ready;
  const r = await fetch("/api/web-push", { credentials: "same-origin", cache: "no-store" });
  const { publicKey } = (await r.json()) as { publicKey: string };
  let sub = await reg.pushManager.getSubscription();
  // A subscription made with another key cannot be used; replace it
  if (sub && sub.options.applicationServerKey) {
    const had = new Uint8Array(sub.options.applicationServerKey);
    const want = b64ToBytes(publicKey);
    if (had.length !== want.length || had.some((v, i) => v !== want[i])) { await sub.unsubscribe(); sub = null; }
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) });
  await send("POST", sub.toJSON());
  try { sessionStorage.setItem(SYNC_KEY, "1"); } catch { /* fine */ }
  return "on";
}

async function turnOff(): Promise<State> {
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (sub) { await send("DELETE", { endpoint: sub.endpoint }); await sub.unsubscribe(); }
  return "off";
}

async function currentState(): Promise<State> {
  if (!supported()) return isIos() && !isStandalone() ? "needs-install" : "unsupported";
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted") return "off";
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  return sub ? "on" : "off";
}

function useAlerts() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { void currentState().then(setState).catch(() => setState("unsupported")); }, []);
  const run = useCallback(async (fn: () => Promise<State>) => {
    setError(""); setState("busy");
    try { setState(await fn()); } catch (e) { setError(e instanceof Error ? e.message : "Alerts could not be changed. Try again."); setState(await currentState().catch(() => "off" as State)); }
  }, []);
  return { state, error, on: () => run(turnOn), off: () => run(turnOff) };
}

export default function WebPushPrompt() {
  const [show, setShow] = useState<"" | "alerts" | "install">("");
  const { state, error, on } = useAlerts();

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    void registration().catch(() => { /* the site works without it */ });
    // Alerts already allowed: keep this browser attached to whoever is signed in now (once per visit)
    if (supported() && Notification.permission === "granted") {
      let synced = false;
      try { synced = sessionStorage.getItem(SYNC_KEY) === "1"; } catch { /* fine */ }
      if (!synced) void (async () => {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) { await send("POST", sub.toJSON()); try { sessionStorage.setItem(SYNC_KEY, "1"); } catch { /* fine */ } }
      })().catch(() => { /* tried again on the next visit */ });
    }
  }, []);

  useEffect(() => {
    if (state === "off" && isStandalone() && !recently(DISMISS_KEY)) setShow("alerts");
    else if (state === "needs-install" && !recently(INSTALL_KEY)) setShow("install");
    else if (state === "on") setShow("");
  }, [state]);

  if (!show) return null;
  const card = "fixed inset-x-3 bottom-[calc(76px+env(safe-area-inset-bottom))] z-40 rounded-2xl border border-border bg-surface p-4 shadow-xl md:inset-x-auto md:bottom-5 md:left-5 md:w-[360px] print:hidden";
  if (show === "install") {
    return (
      <div role="region" aria-label="Install on iPhone" className={card}>
        <p className="text-sm font-semibold">Add Hifi One to your Home Screen</p>
        <p className="mt-1 text-sm text-muted">Tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. It opens full screen and can send you alerts.</p>
        <div className="mt-3 flex gap-2">
          <Link href="/site/app#iphone" className="btn">Show me how</Link>
          <button type="button" className="btn-ghost" onClick={() => { remember(INSTALL_KEY); setShow(""); }}>Not now</button>
        </div>
      </div>
    );
  }
  return (
    <div role="region" aria-label="Turn on alerts" className={card}>
      <p className="flex items-center gap-2 text-sm font-semibold"><Icon name="bell" className="h-4 w-4 text-primary" />Turn on alerts on this phone</p>
      <p className="mt-1 text-sm text-muted">Get new tasks, approvals and messages as phone alerts, even when Hifi One is closed.</p>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
      <div className="mt-3 flex gap-2">
        <button type="button" className="btn" disabled={state === "busy"} onClick={() => void on()}>{state === "busy" ? "Turning on…" : "Turn on alerts"}</button>
        <button type="button" className="btn-ghost" onClick={() => { remember(DISMISS_KEY); setShow(""); }}>Not now</button>
      </div>
    </div>
  );
}

// "Alerts on this device" for the Notifications pages.
export function AlertsToggle() {
  const { state, error, on, off } = useAlerts();
  if (state === null) return null;
  const text: Record<State, string> = {
    on: "Alerts are on for this device.",
    off: "Get new tasks, approvals and messages as alerts on this device, even when Hifi One is closed.",
    busy: "One moment…",
    blocked: "Alerts are blocked for Hifi One on this device. Allow them in the device's settings for this site, then come back.",
    "needs-install": "On iPhone, alerts work once Hifi One is on your Home Screen (iOS 16.4 or newer): tap Share, then Add to Home Screen, and open it from there.",
    unsupported: "This browser cannot show alerts. Use Safari on iPhone (from the Home Screen), Chrome on Android, or a computer browser.",
  };
  return (
    <div className="card flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-sm font-semibold"><Icon name="bell" className="h-4 w-4 text-primary" />Alerts on this device</p>
        <p className="mt-0.5 text-sm text-muted">{text[state]}</p>
        {error && <p role="alert" className="mt-1 text-sm text-danger">{error}</p>}
      </div>
      {state === "off" && <button type="button" className="btn" onClick={() => void on()}>Turn on alerts</button>}
      {state === "busy" && <button type="button" className="btn" disabled>Working…</button>}
      {state === "on" && <button type="button" className="btn-ghost" onClick={() => void off()}>Turn off</button>}
      {state === "needs-install" && <Link href="/site/app#iphone" className="btn-ghost">Show me how</Link>}
    </div>
  );
}
