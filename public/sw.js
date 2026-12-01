// Hifi One service worker. Two jobs:
// 1. Let /field open when the phone has no signal, so a visit can still be saved on the phone (the queue itself lives in IndexedDB,
//    see src/lib/field-queue.ts). It touches nothing else: every other request goes straight to the network.
// 2. Show phone and browser alerts (Web Push, src/lib/web-push.ts): on an iPhone this works once Hifi One is added to the Home Screen
//    (iOS 16.4 or newer). Tapping an alert opens its screen, in an open Hifi One window when there is one.
//   - A navigation to /field: network first; the fresh page is kept; offline, the kept copy is served.
//   - Hashed build files under /_next/static/: cache first (their names change when their content does).
// Nothing with a session or business data is cached beyond the one page the agent opened, and that page shows only the agent's own data.
const VERSION = "field-v3";
const PAGE_CACHE = `${VERSION}-page`;
const ASSET_CACHE = `${VERSION}-assets`;

self.addEventListener("install", (event) => { event.waitUntil(self.skipWaiting()); });
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (!k.startsWith(VERSION)) await caches.delete(k);
    await self.clients.claim();
    // The page that registered this worker was loaded before the worker existed, so keep a copy now rather than waiting for the next visit
    try { const r = await fetch(new Request("/field", { credentials: "same-origin", cache: "no-store" })); if (r.ok) await keepPage(r); } catch { /* offline already; the next online load keeps a copy */ }
  })());
});

// Keep the page and every build file it names (scripts, styles), so an offline open does not depend on the browser's own HTTP cache
async function keepPage(res) {
  const html = await res.clone().text();
  const page = await caches.open(PAGE_CACHE);
  await page.put("/field", res);
  const assets = [...new Set(html.match(/\/_next\/static\/[^"'\s)]+/g) || [])];
  const c = await caches.open(ASSET_CACHE);
  await Promise.all(assets.map(async (u) => { if (!(await c.match(u))) { try { const a = await fetch(u); if (a.ok) await c.put(u, a); } catch { /* skipped */ } } }));
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate" && url.pathname === "/field") {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        if (fresh.ok && fresh.type === "basic") event.waitUntil(keepPage(fresh.clone()));
        return fresh;
      } catch {
        const kept = await caches.match("/field");
        return kept ?? new Response("<!doctype html><meta charset=utf-8><title>Offline</title><p style=\"font-family:system-ui;padding:2rem\">You are offline and this screen has not been opened on this phone before. Open it once with signal; after that it works offline.</p>", { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
      }
    })());
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith((async () => {
      const c = await caches.open(ASSET_CACHE);
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    })());
  }
});

// ---------- alerts ----------
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data ? event.data.text() : "" }; }
  const title = typeof data.title === "string" && data.title ? data.title : "Hifi One";
  const url = typeof data.url === "string" && data.url.startsWith("/") && !data.url.startsWith("//") ? data.url : "/";
  // Safari requires every push to show an alert, so one is always shown
  event.waitUntil(self.registration.showNotification(title, { body: typeof data.body === "string" ? data.body : "", icon: "/icons/icon-192.png?v=2", badge: "/icons/icon-192.png?v=2", data: { url } }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const w of wins) {
      if (new URL(w.url).origin === self.location.origin && "focus" in w) {
        try { await w.navigate(url); } catch { /* an uncontrolled window cannot be steered; it is still brought forward */ }
        return w.focus();
      }
    }
    return self.clients.openWindow(url);
  })());
});
