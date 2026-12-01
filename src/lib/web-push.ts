// Web Push: phone and browser alerts for the website and the iPhone home-screen app (iOS 16.4 or newer, after "Add to Home Screen"),
// Android Chrome and computers. Free of Next.js imports. Best effort, like the Android app's push: a failed send never breaks the
// action that caused the notification (the in-app notification is always saved first).
//
// Keys (VAPID): WEB_PUSH_PUBLIC_KEY and WEB_PUSH_PRIVATE_KEY when set; otherwise a pair is made on the server the first time it is
// needed and kept in STORAGE_DIR/web-push/vapid.json (never sent anywhere; only the public half reaches browsers). Losing the file
// only means people tap "Turn on alerts" once more.
import fs from "node:fs";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import webpush from "web-push";

export const webPushRoot = () => path.resolve(process.env.STORAGE_DIR ?? path.resolve(process.cwd(), ".data", "files"), "web-push");
type Keys = { publicKey: string; privateKey: string };
let cached: Keys | null = null;

export function vapidKeys(root = webPushRoot()): Keys {
  if (process.env.WEB_PUSH_PUBLIC_KEY && process.env.WEB_PUSH_PRIVATE_KEY) return { publicKey: process.env.WEB_PUSH_PUBLIC_KEY, privateKey: process.env.WEB_PUSH_PRIVATE_KEY };
  if (cached) return cached;
  const file = path.join(root, "vapid.json");
  const read = (): Keys | null => { try { const k = JSON.parse(fs.readFileSync(file, "utf8")) as Keys; return k.publicKey && k.privateKey ? k : null; } catch { return null; } };
  let keys = read();
  if (!keys) {
    fs.mkdirSync(root, { recursive: true, mode: 0o700 });
    const made = webpush.generateVAPIDKeys();
    // wx: if two first requests race, the second keeps the first one's keys
    try { fs.writeFileSync(file, JSON.stringify(made), { mode: 0o600, flag: "wx" }); } catch { /* already written */ }
    keys = read() ?? made;
  }
  cached = keys;
  return keys;
}

const SUBJECT = () => process.env.WEB_PUSH_SUBJECT || `mailto:${process.env.MAIL_FROM_ADDRESS || "support@hifimarketing.co"}`;

// What the browser hands over when the person allows alerts (PushSubscription.toJSON()).
export type BrowserSubscription = { endpoint: string; keys: { p256dh: string; auth: string } };
const B64URL = /^[A-Za-z0-9_-]+={0,2}$/;
export function parseSubscription(v: unknown): BrowserSubscription | null {
  const o = v as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  if (!o || typeof o.endpoint !== "string" || !o.keys) return null;
  const { p256dh, auth } = o.keys;
  if (typeof p256dh !== "string" || typeof auth !== "string" || !B64URL.test(p256dh) || !B64URL.test(auth) || p256dh.length > 200 || auth.length > 100) return null;
  let url: URL;
  try { url = new URL(o.endpoint); } catch { return null; }
  // Only real push services over HTTPS: the server will POST to this address, so it must never point inside the network
  if (url.protocol !== "https:" || o.endpoint.length > 1000 || !isPushService(url.hostname)) return null;
  return { endpoint: o.endpoint, keys: { p256dh, auth } };
}
// Apple (iPhone, Mac Safari), Google (Chrome, Edge on Android), Mozilla (Firefox), Microsoft (Edge on Windows)
const PUSH_HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];
export const isPushService = (host: string) => PUSH_HOSTS.some((r) => r.test(host));

// A short device label for "Alerts are on for: iPhone" (never the full user agent).
export const deviceLabel = (ua: string) => (/iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Macintosh/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "Browser");

export async function saveSubscription(db: PrismaClient, userId: string, sub: BrowserSubscription, ua: string) {
  // One browser belongs to whoever signed in on it last
  return db.webPushSubscription.upsert({
    where: { endpoint: sub.endpoint },
    create: { userId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, device: deviceLabel(ua) },
    update: { userId, p256dh: sub.keys.p256dh, auth: sub.keys.auth, device: deviceLabel(ua), lastSeenAt: new Date() },
  });
}

// A person can only remove their own browser's subscription.
export const removeSubscription = (db: PrismaClient, userId: string, endpoint: string) => db.webPushSubscription.deleteMany({ where: { userId, endpoint } });

// Only same-site paths in the person's own area are opened from an alert (a Client's alert never opens a staff screen); anything
// else opens their inbox.
export function safeLink(link: string | null | undefined, userType: string) {
  const inbox = inboxFor(userType);
  if (!link || !link.startsWith("/") || link.startsWith("//") || link.startsWith("/\\")) return inbox;
  if (userType === "CLIENT") return link.startsWith("/portal") ? link : inbox;
  if (userType === "VENDOR") return link.startsWith("/vendor") ? link : inbox;
  return link;
}

// Where a tapped alert without its own link opens: the person's own inbox
export const inboxFor = (userType: string) => (userType === "CLIENT" ? "/portal/notifications" : userType === "VENDOR" ? "/vendor/notifications" : "/notifications");

export async function webPushToUser(db: PrismaClient, userId: string, n: { title: string; body?: string | null; link?: string | null }) {
  if (process.env.NODE_ENV === "test" || process.env.PUSH_DISABLED === "1") return;
  const subs = await db.webPushSubscription.findMany({ where: { userId }, select: { id: true, endpoint: true, p256dh: true, auth: true, user: { select: { userType: true } } } });
  if (subs.length === 0) return;
  const keys = vapidKeys();
  const payload = JSON.stringify({ title: n.title.slice(0, 120), body: n.body?.slice(0, 240) ?? "", url: safeLink(n.link, subs[0].user.userType) });
  const gone: string[] = [];
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { vapidDetails: { subject: SUBJECT(), publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 60 * 60 * 24, timeout: 5000 });
    } catch (e) {
      // 404/410: the person turned alerts off or removed the app, so stop sending there
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) gone.push(s.id);
    }
  }));
  if (gone.length) await db.webPushSubscription.deleteMany({ where: { id: { in: gone } } });
}
