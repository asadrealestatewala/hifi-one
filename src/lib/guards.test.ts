// Authorization coverage. Hiding a menu item is never protection, so this test scans the source and
// fails if any page or server action in a protected area forgets to check who is calling.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "..", "app");

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}
const files = walk(root).map((f) => f.replace(/\\/g, "/"));
const rel = (f: string) => f.slice(root.replace(/\\/g, "/").length + 1);
const read = (f: string) => fs.readFileSync(f, "utf8");

// Which guard each protected area must use
const AREAS: { prefix: string; guard: RegExp; label: string }[] = [
  { prefix: "(app)/", guard: /require(Permission|User)\(/, label: "requirePermission/requireUser" },
  { prefix: "portal/", guard: /requireClientUser\(/, label: "requireClientUser" },
  { prefix: "vendor/", guard: /requireVendorUser\(/, label: "requireVendorUser" },
  { prefix: "partner/", guard: /requirePartnerUser\(/, label: "requirePartnerUser" },
  { prefix: "room/", guard: /requirePermission\(/, label: "requirePermission" },
  { prefix: "home/", guard: /requireUser\(/, label: "requireUser" }, // the sign-in landing: redirects only
];

// Pages that are intentionally public or only redirect
const PUBLIC = new Set(["onboarding/[token]/page.tsx", "unsubscribe/[token]/page.tsx", "login/page.tsx", "login/verify/page.tsx", "login/forgot/page.tsx", "forbidden/page.tsx", "invite/[token]/page.tsx", "setup/page.tsx", "reset/[token]/page.tsx", "join/[token]/page.tsx", "sign/[token]/page.tsx", "clout-report/[token]/page.tsx", "a/[token]/page.tsx", "review/[token]/page.tsx", "on-computer/page.tsx"]);

// Pages that only need a signed-in employee because they show the caller's own data and check
// record ownership or permissions themselves. Everything else in (app) must call requirePermission.
// Pages that hold no data of their own: they list what the reader may already open, each row behind its own
// permission, and the screen they link to checks again. `(app)/settings/page.tsx` shows only the setup screens the
// person may open and sends them to /forbidden when that is none.
const OWN_DATA_PAGES = new Set(["(app)/account/password/page.tsx", "(app)/account/security/page.tsx", "(app)/notifications/page.tsx", "(app)/approvals/page.tsx", "(app)/settings/page.tsx", "(app)/me/page.tsx", "(app)/me/profile/page.tsx", "(app)/me/help/page.tsx", "(app)/me/circulars/page.tsx", "(app)/me/tasks/page.tsx", "(app)/me/week/page.tsx", "(app)/payslips/[id]/page.tsx", "(app)/expenses/[id]/page.tsx", "(app)/mail/page.tsx", "(app)/mail/[id]/page.tsx", "(app)/mail/compose/page.tsx"]);

describe("every protected page checks the caller", () => {
  const pages = files.filter((f) => f.endsWith("/page.tsx"));
  for (const f of pages) {
    const r = rel(f);
    // The public website (route group "(site)") has its own rules, checked below
    if (PUBLIC.has(r) || r.startsWith("(site)/")) continue;
    const area = AREAS.find((a) => r.startsWith(a.prefix));
    it(`${r} is guarded`, () => {
      expect(area, `${r} is outside every known area`).toBeDefined();
      const src = read(f);
      if (r.startsWith("(app)/")) {
        // The layout only proves the caller is a signed-in employee. The page itself must check a permission.
        const ok = OWN_DATA_PAGES.has(r) ? /requireUser\(/.test(src) : /requirePermission\(/.test(src);
        expect(ok, `${r} must call ${OWN_DATA_PAGES.has(r) ? "requireUser" : "requirePermission"} itself`).toBe(true);
      } else {
        expect(area!.guard.test(src), `${r} must call ${area!.label}`).toBe(true);
      }
    });
  }
});

// Split a file into server action bodies: inline ("use server" inside a function) and top-level actions files
function actionBodies(src: string): { name: string; body: string }[] {
  const out: { name: string; body: string }[] = [];
  const topLevel = /^\s*["']use server["'];?\s*$/m.test(src.split("\n").slice(0, 3).join("\n"));
  const fnRe = /(export\s+)?async function (\w+)\s*\([^)]*\)[^{]*\{/g;
  let m: RegExpExecArray | null;
  while ((m = fnRe.exec(src))) {
    const exported = Boolean(m[1]);
    const start = m.index + m[0].length;
    let depth = 1;
    let i = start;
    while (i < src.length && depth > 0) {
      if (src[i] === "{") depth++;
      else if (src[i] === "}") depth--;
      i++;
    }
    const body = src.slice(start, i);
    // In a "use server" file only exported functions are reachable as actions; inline actions declare it inside the body
    if ((topLevel && exported) || /^\s*["']use server["']/.test(body)) out.push({ name: m[2], body });
  }
  return out;
}

// Pre-sign-in screens. Each is protected by something else: a password, a code, an emailed or handed-over secret token, or the one-time empty-system check.
// join/[token] is the guest entrance to a meeting: protected by the secret in the link, the host's waiting room and a rate limit.
// onboarding/[token] needs the emailed link plus the 6-digit code from it; unsubscribe/[token] a signed token. Both are rate limited.
// review/[token] is a client's weekly review form: one secret link per client and week, single use, expires, rate limited.
const PUBLIC_ACTIONS = new Set(["review/[token]/page.tsx", "onboarding/[token]/page.tsx", "unsubscribe/[token]/page.tsx", "login/page.tsx", "login/verify/page.tsx", "login/forgot/page.tsx", "invite/[token]/page.tsx", "setup/page.tsx", "reset/[token]/page.tsx", "join/[token]/page.tsx", "sign/[token]/page.tsx", "a/[token]/page.tsx"]);

describe("every server action checks the caller", () => {
  for (const f of files.filter((x) => /\.(tsx?|ts)$/.test(x) && !x.endsWith(".test.ts"))) {
    const src = read(f);
    if (!/["']use server["']/.test(src)) continue;
    const r = rel(f);
    for (const a of actionBodies(src)) {
      // Public by design: sign-in, and accepting an emailed invitation (protected by a secret token)
      if (PUBLIC_ACTIONS.has(r)) continue;
      it(`${r} › ${a.name}`, () => {
        expect(/require(Permission|User|ClientUser|VendorUser|PartnerUser|Session|MobileUser|MobileClient|MobileAccount)\(|\blogout\(/.test(a.body), `${r} ${a.name} must call a require* guard`).toBe(true);
      });
    }
  }
  it("found the actions it is meant to protect", () => {
    const n = files.filter((f) => /["']use server["']/.test(read(f))).length;
    expect(n).toBeGreaterThan(20);
  });
});

describe("every route handler checks the caller", () => {
  // Public by design: the health check returns nothing but "ok"
  // The calendar feed is opened by calendar apps that cannot sign in; it is protected by a long secret address instead
  // and must resolve that secret through eventsForToken (which refuses unknown, switched-off and inactive-user tokens).
  // The desktop agent endpoints sign in with a device token instead of a browser session (see the agent test below).
  // The website's contact and apply forms are public by design: same-site, rate limited and validated (see the website tests below)
  // llms.txt and llms-full.txt are the public summary of the public website for AI answer engines: static text, no data behind sign-in
  // The Solution feed is called by the Solutions' servers, which cannot sign in: every report must carry a fresh HMAC signature (checked below)
  const PUBLIC_ROUTES = new Set(["api/solution-feed/[code]/route.ts", "api/site/contact/route.ts", "api/site/apply/route.ts", "api/site/discovery/o/[token]/route.ts", "api/site/discovery/c/[token]/route.ts", "api/site/discovery/u/[token]/route.ts", "api/site/discovery/book/[token]/route.ts", "api/site/discovery/status/route.ts", "api/partners/inquiry/route.ts", "api/partners/apply/route.ts", "api/health/route.ts", "api/calendar/[token]/route.ts", "api/agent/enroll/route.ts", "api/agent/policy/route.ts", "api/agent/ingest/route.ts", "api/agent/screenshot/route.ts", "api/jobs/run/route.ts", "api/leads/capture/route.ts", "api/meetings/[id]/events/route.ts", "api/meetings/[id]/signal/route.ts", "api/meetings/[id]/chat/route.ts", "api/meetings/[id]/admin/route.ts", "api/mail/inbound/route.ts", "api/unsubscribe/route.ts", "api/mobile/v1/login/route.ts", "api/mobile/v1/mfa/route.ts", "api/app/android/route.ts", "api/app/web-login/route.ts", "api/app-updates/route.ts", "api/app-updates/assets/[id]/[key]/route.ts", "api/app-updates/certificate/route.ts", "a/[token]/f/[fileId]/route.ts", "api/social/media/[token]/route.ts", "llms.txt/route.ts", "llms-full.txt/route.ts", "api/search/feed/route.ts"]);
  for (const f of files.filter((x) => x.endsWith("/route.ts"))) {
    const r = rel(f);
    if (PUBLIC_ROUTES.has(r)) continue;
    it(`${r} is guarded`, () => {
      expect(/require(Permission|User|ClientUser|VendorUser|PartnerUser|Session|MobileUser|MobileClient|MobileAccount)\(/.test(read(f)), `${r} must call a require* guard`).toBe(true);
    });
  }
});

describe("the Solution feed", () => {
  it("accepts only signed reports, through the feed service", () => {
    const src = read(path.resolve(__dirname, "../app/api/solution-feed/[code]/route.ts"));
    expect(src).toContain("ingestReport(");
    expect(src).toContain("x-feed-signature");
    expect(read(path.resolve(__dirname, "solution-feed.ts"))).toContain("signatureOk(secret");
  });
});

describe("the mobile API", () => {
  // Sign-in (two steps) is public by design and shares the website's credential check, limits and lockout; everything else needs a bearer session.
  it("sign-in routes use the shared credential and second-factor checks", () => {
    expect(read(path.resolve(__dirname, "../app/api/mobile/v1/login/route.ts"))).toContain("checkCredentials(");
    expect(read(path.resolve(__dirname, "../app/api/mobile/v1/mfa/route.ts"))).toContain("checkSecondFactor(");
  });
  it("only staff, client, partner and vendor sessions pass the mobile guards, each to its own part", () => {
    const src = read(path.resolve(__dirname, "mobile-api.ts"));
    expect(read(path.resolve(__dirname, "mobile-kind.ts"))).toContain('u.userType === "EMPLOYEE" ? "staff" : u.userType === "CLIENT" && u.clientId ? "client" : u.userType === "PARTNER" ? "partner" : u.userType === "VENDOR" && u.vendorId ? "vendor" : null');
    expect(src).toContain("const kind = mobileKind(user)");
    expect(src).toContain("allowed.includes(kind)");
    expect(src).toContain("needsMfaSetup(");
    expect(src).toContain("mustChangePassword");
  });
});

describe("the public website", () => {
  // Route group "(site)": "/" for visitors and every page under /site. Only "/" may read the session (to send staff to the ERP);
  // every other website file is static content and must never touch the database, a session or write anything.
  const siteFiles = files.filter((x) => rel(x).startsWith("(site)/") && /\.(ts|tsx)$/.test(x));
  it("found the website pages", () => {
    expect(siteFiles.filter((x) => x.endsWith("/page.tsx")).length).toBeGreaterThan(10);
  });
  for (const f of siteFiles) {
    if (rel(f) === "(site)/page.tsx") continue;
    // Hifi Partner Stack (/partners): the page shows the programme as configured in Partner Stack, and the certificate check (and its link preview
    // image) reads one certificate by its secret id, so these two may read the database. They never touch a session, never write, and keep the same
    // ban on cookies, headers and server actions (the forms post to /api/partners/*, which is rate limited and same-site only).
    // The app download page (/site/app) reads which app version is offered (Settings -> Mobile app) the same read-only way.
    // The private discovery call booking page (/site/book/<token>) reads one invite by its secret token, read-only; booking, cancelling and
    // unsubscribing go through /api/site/discovery/*, which is rate limited and same-site only.
    const readsProgramme = /^\(site\)\/(partners\/(page|verify\/\[id\]\/(page|opengraph-image))|site\/app\/page|site\/book\/\[token\]\/page)\.tsx$/.test(rel(f));
    it(`${rel(f)} is ${readsProgramme ? "read-only public content, without a session" : "static content, without the database or a session"}`, () => {
      const src = read(f);
      if (readsProgramme) {
        expect(src).not.toMatch(/@\/lib\/(auth|session|guards)|cookies\(|headers\(|["']use server["']|\.(create|update|upsert|delete)(Many)?\(/);
        return;
      }
      expect(src).not.toMatch(/@\/lib\/(db|auth|session|guards)|prisma|cookies\(|headers\(|["']use server["']/);
      expect(src).not.toMatch(/export const dynamic = "force-dynamic"/);
    });
  }
  it('"/" only decides between setup, the ERP and the website', () => {
    const src = read(path.join(root, "(site)/page.tsx"));
    expect(src).toContain("homeDestination(");
    expect(src).not.toMatch(/["']use server["']|export async function (POST|PUT|PATCH|DELETE)/);
  });
  it("the form endpoints only accept same-site, rate-limited submissions", () => {
    for (const r of ["api/site/contact/route.ts", "api/site/apply/route.ts", "api/partners/inquiry/route.ts", "api/partners/apply/route.ts"]) {
      const src = read(path.join(root, r));
      expect(src, r).toContain("sameSite(req)");
      expect(src, r).toMatch(/limiter\(/);
      expect(src, r).not.toMatch(/export (async )?function (GET|PUT|PATCH|DELETE)/);
    }
  });
  it("the discovery booking endpoint only accepts same-site, rate-limited requests", () => {
    const src = read(path.join(root, "api/site/discovery/book/[token]/route.ts"));
    expect(src).toContain("sameSite(req)");
    expect(src).toMatch(/limiter\(/);
  });
});

describe("the asset upload route", () => {
  it("answers with a relative redirect, never one built from the request URL (behind nginx that is localhost)", () => {
    const src = read(path.join(root, "api/projects/[id]/assets/route.ts"));
    expect(src).not.toMatch(/NextResponse\.redirect|new URL\([^)]*req\.url/);
    expect(src).toMatch(/status:\s*303/);
    expect(src).toMatch(/Location:\s*`\/projects\//);
  });
});

describe("the public asset preview links", () => {
  it("resolve the secret, honour the password and answer a plain 404 otherwise", () => {
    const page = read(path.join(root, "a/[token]/page.tsx"));
    const file = read(path.join(root, "a/[token]/f/[fileId]/route.ts"));
    for (const src of [page, file]) { expect(src).toContain("resolveShare("); expect(src).toContain("isUnlocked("); }
    expect(file).toContain("fileForShare(");
    expect(file).toMatch(/status:\s*404/);
    expect(file).not.toMatch(/export (async )?function (POST|PUT|PATCH|DELETE)/);
    expect(page).toContain("limiter(");
  });
});

describe("the search feed for the weekly content run", () => {
  // Public route by design: no session, a bearer token saved by a Super Admin (SEARCH_FEED_TOKEN) selects the organization
  it("answers only to the saved token, says nothing useful otherwise and returns no personal or financial data", () => {
    const src = read(path.resolve(__dirname, "../app/api/search/feed/route.ts"));
    expect(src).toContain("orgForFeedToken(");
    expect(src).toContain("limiter(");
    expect(src).toMatch(/404/);
    expect(src).toContain("no-store");
    expect(src).not.toMatch(/export (async )?function (POST|PUT|PATCH|DELETE)/);
    expect(src).not.toMatch(/leads\.recent|won\b|invoice/i);
  });
});

describe("the secret-address calendar feed", () => {
  it("only serves what eventsForToken returns, and says nothing useful for a bad token", () => {
    const src = read(path.resolve(__dirname, "../app/api/calendar/[token]/route.ts"));
    expect(src).toContain("eventsForToken(");
    expect(src).toMatch(/status:\s*404/);
    expect(src).toContain("no-store");
  });
});

describe("the desktop agent endpoints", () => {
  it("authenticate the device (or redeem a one-time code) before doing anything", () => {
    for (const r of ["policy", "ingest", "screenshot"]) {
      const src = read(path.resolve(__dirname, `../app/api/agent/${r}/route.ts`));
      expect(src, r).toContain("deviceFrom(req)");
      expect(src, r).toMatch(/401/);
    }
    expect(read(path.resolve(__dirname, "../app/api/agent/enroll/route.ts"))).toContain("enrollDevice(");
    expect(read(path.resolve(__dirname, "../lib/agent-http.ts"))).toContain("authenticateDevice(");
  });
});

describe("the inbound mail webhook", () => {
  it("checks the Resend signature before reading anything, and fetches the email from Resend instead of trusting the request", () => {
    const src = read(path.resolve(__dirname, "../app/api/mail/inbound/route.ts"));
    expect(src).toContain("verifyWebhook(");
    expect(src).toMatch(/401/);
    expect(src.indexOf("verifyWebhook(")).toBeLessThan(src.indexOf("JSON.parse("));
    expect(src).toContain("resendFetcher(");
    expect(src).not.toMatch(/export (async )?function (GET|PUT|PATCH|DELETE)/);
  });
});

describe("the live meeting endpoints", () => {
  it("identify the caller by their participant ticket before doing anything", () => {
    for (const r of ["events", "signal", "chat", "admin"]) {
      const src = read(path.resolve(__dirname, `../app/api/meetings/[id]/${r}/route.ts`));
      expect(src, r).toContain("authenticateParticipant(");
      expect(src, r).toMatch(/404/);
    }
  });
});

describe("secrets never live in source", () => {
  const srcFiles = walk(path.resolve(__dirname, "..")).filter((f) => /\.(tsx?|json|mjs)$/.test(f) && !/\.test\./.test(f));
  it("has no hard-coded keys, tokens or passwords", () => {
    const bad = srcFiles.filter((f) => /(sk_live_|AKIA[0-9A-Z]{16}|-----BEGIN (RSA |EC )?PRIVATE KEY-----|api[_-]?key\s*[:=]\s*["'][A-Za-z0-9]{16,})/i.test(read(f)));
    expect(bad).toEqual([]);
  });
  it(".env files are ignored by git and only the example is committed", () => {
    const gi = fs.readFileSync(path.resolve(__dirname, "..", "..", ".gitignore"), "utf8");
    expect(gi).toMatch(/^\.env$/m);
    expect(gi).toMatch(/^!\.env\.example$/m);
  });
});

// A user whose role requires two-step is redirected to /account/security until it is on. The actions that
// turn it on must let that user through too, or "Set up" just bounces back to the same page.
describe("two-step setup is reachable while it is required", () => {
  const src = read(path.join(root, "(app)/account/security/actions.ts"));
  for (const name of ["startMfa", "confirmMfa"]) {
    it(`${name} allows MFA setup`, () => {
      const body = actionBodies(src).find((a) => a.name === name)?.body ?? "";
      expect(body, `${name} must call requireUser({ allowMfaSetup: true })`).toMatch(/requireUser\(\{[^}]*allowMfaSetup:\s*true/);
    });
  }
});

describe("automatic app updates", () => {
  it("only people who publish the app can upload or send an update", () => {
    expect(read(path.resolve(__dirname, "../app/api/app-updates/upload/route.ts"))).toContain('requirePermission("app.publish"');
    const actions = read(path.resolve(__dirname, "../app/(app)/settings/mobile-app/actions.ts"));
    for (const fn of ["sendUpdateToPhones", "goBackToInstalled", "removeUpdate"]) expect(actions).toMatch(new RegExp(`function ${fn}[\\s\\S]*?requirePermission\\("app.publish"\\)`));
  });
});
