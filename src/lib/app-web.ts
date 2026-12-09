// Website pages inside the Hifi One Android app. The app shows its own phone screens where they exist and opens every other
// website page inside the app, already signed in, so a module added to the website appears in the app the same day.
// Pure (no server-only imports), so the rules are tested directly and the middleware can use them.

// The app adds this to its browser's user agent ("... HifiOneApp/0.8.0"), so the server knows a page is shown inside the app.
export const APP_UA_MARK = "HifiOneApp/";
export const isInAppRequest = (userAgent: string | null | undefined) => !!userAgent && userAgent.includes(APP_UA_MARK);

// Pages that never open on a phone, by the rule agreed for the app: no CNIC, bank details, partner ID documents, monitoring
// screenshots, payroll, ledger postings or recording payments on phones. Inside the app these show "Open on a computer"
// instead (the middleware enforces it on the server; the app also stops before loading them). Each entry covers the page and
// everything under it, so "/hr/employees/" covers every staff record but not the directory list itself.
export const COMPUTER_ONLY: { prefix: string; why: string }[] = [
  { prefix: "/payroll", why: "Payroll" },
  { prefix: "/finance/payments", why: "Recording payments" },
  { prefix: "/finance/partner-payments", why: "Partner payments" },
  { prefix: "/finance/journals", why: "Journal entries" },
  { prefix: "/finance/ledger", why: "The books" },
  { prefix: "/settings/bank-accounts", why: "Bank accounts" },
  { prefix: "/settings/monitoring", why: "Monitoring settings" },
  { prefix: "/hr/monitoring", why: "Time tracking and screenshots" },
  { prefix: "/hr/documents", why: "Staff documents" },
  { prefix: "/hr/employees/", why: "Staff records (CNIC and bank details)" },
  { prefix: "/me/profile", why: "Your profile with bank details" },
  { prefix: "/partner/details", why: "Partner details and ID documents" },
];

// The rule for one path. Query strings and trailing slashes do not change the answer.
export function computerOnly(path: string): string | null {
  const p = (path.split(/[?#]/)[0] || "/").replace(/\/+$/, "") || "/";
  for (const c of COMPUTER_ONLY) {
    if (c.prefix.endsWith("/")) { if (p.startsWith(c.prefix)) return c.why; }
    else if (p === c.prefix || p.startsWith(c.prefix + "/")) return c.why;
  }
  return null;
}

// Where the app may send a person after signing the in-app browser in: a path on this site only, never another host.
export function safeNextPath(next: string | null | undefined, fallback = "/"): string {
  if (!next || typeof next !== "string" || next.length > 500) return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\") || /[\r\n\t]/.test(next)) return fallback;
  return next;
}

// Each sign-in code for the in-app browser works once. Codes live 60 seconds, so this memory only ever holds a minute of them.
// The server runs as one process. Were it ever several, a code could be redeemed once per process within its 60 seconds,
// still only for the same person's own session.
const used = new Map<string, number>();
export function claimOnce(id: string, expiresAtMs: number, now = Date.now()): boolean {
  for (const [k, exp] of used) if (exp < now) used.delete(k);
  if (used.has(id) || expiresAtMs < now) return false;
  used.set(id, expiresAtMs);
  return true;
}
