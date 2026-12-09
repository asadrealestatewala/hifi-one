import * as Application from "expo-application";
import { API_URL, ApiError, api } from "./api";

// Website pages inside the app. The app keeps its own phone screens where they exist and opens every other website page in
// an in-app browser, already signed in, so a module added to the website appears here at once.
// Signing in: the app trades its session for a one-minute, one-use link (/api/mobile/v1/web-session); opening that link sets
// the website cookie for this same session inside the in-app browser. After that, pages open directly. Signing out anywhere
// ends both. The server also refuses computer-only pages to the in-app browser (it shows "Open on a computer").

export type MenuItem = { label: string; path: string; computerOnly?: string };
export type MenuGroup = { id: string; title: string; items: MenuItem[] };
export type AppMenu = { home: string; groups: MenuGroup[]; computerOnly: { prefix: string; why: string }[] };

export const APP_HOST = new URL(API_URL).host;
// Added to the in-app browser's user agent so the website knows it is inside the app (it hides its own phone tab bar).
export const userAgentMark = () => `HifiOneApp/${Application.nativeApplicationVersion ?? "0"}`;

let rules: AppMenu["computerOnly"] = [];
let signedIn = false;
export const setComputerOnly = (r: AppMenu["computerOnly"]) => { rules = r; };
export const markWebSignedIn = (v: boolean) => { signedIn = v; };

// The same rule as the server's computerOnly() (src/lib/app-web.ts), from the list the server sent with the menu.
export function computerOnlyWhy(path: string): string | null {
  const p = (path.split(/[?#]/)[0] || "/").replace(/\/+$/, "") || "/";
  for (const c of rules) {
    if (c.prefix.endsWith("/")) { if (p.startsWith(c.prefix)) return c.why; }
    else if (p === c.prefix || p.startsWith(c.prefix + "/")) return c.why;
  }
  return null;
}

// The address to load for a website path: directly once the in-app browser is signed in, otherwise through a sign-in link.
export async function webAddress(path: string, fresh = false): Promise<string> {
  if (signedIn && !fresh) return `${API_URL}${path}`;
  const r = await api<{ url: string }>("web-session", { method: "POST", body: { path } });
  return `${API_URL}${r.url}`;
}

// The phone's own browser for files (PDF invoices, exports): Android's in-app browser cannot save files, so the file opens
// through a one-use sign-in link of the same session in the phone's browser, which downloads it.
export async function fileAddress(path: string): Promise<string> {
  const r = await api<{ url: string }>("web-session", { method: "POST", body: { path } });
  return `${API_URL}${r.url}`;
}

export const looksLikeFile = (path: string) => /\.(pdf|xlsx|xls|csv|zip|docx|png|jpe?g)(\?|$)/i.test(path) || /\/(pdf|export|download)(\/|\?|$)/i.test(path) || path.startsWith("/api/files/");

export const isComputerOnlyError = (e: unknown) => e instanceof ApiError && e.code === "computer_only";
