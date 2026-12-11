import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { finishGoogleLogin, GOOGLE_SIGNIN_SCOPES, googleClient } from "./google-signin";
import { getKey, setKey } from "./integration-keys";
import { googleAuth, importAnalytics, importGoogleSearch } from "./search-import";
import { searchGrowth } from "./search-growth";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://hifi:hifi_local_dev@localhost:54329/hifi_one_test";
const db = new PrismaClient({ datasourceUrl: url });
const SECRET = process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32 ? process.env.SESSION_SECRET : "t".repeat(48);
process.env.SESSION_SECRET = SECRET;
const TODAY = "2026-12-10";
const D = { baseUrl: "https://hifi.test" };
const CLIENT = JSON.stringify({ web: { client_id: "123-abc.apps.googleusercontent.com", client_secret: "GOCSPX-secret-value", redirect_uris: ["https://hifi.test/api/integrations/google/callback"] } });
const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const SA = JSON.stringify({ type: "service_account", client_email: "search@hifi-one.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) });
let org: string, user: string;

// A stand-in for Google: the code exchange, the refresh grant, the userinfo call and the two read APIs
const seen: { url: string; body: string; auth: string }[] = [];
const google = (o: { scope?: string; refresh?: boolean; refreshStatus?: number } = {}) => (async (input: string | URL | Request, init?: RequestInit) => {
  const u = String(input), body = String(init?.body ?? ""), auth = String((init?.headers as Record<string, string> | undefined)?.authorization ?? "");
  seen.push({ url: u, body, auth });
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
  if (u === "https://oauth2.googleapis.com/token") {
    const p = new URLSearchParams(body);
    if (p.get("grant_type") === "authorization_code") return json({ access_token: "first", refresh_token: o.refresh === false ? undefined : "1//refresh-token-from-google", scope: o.scope ?? GOOGLE_SIGNIN_SCOPES.join(" ") });
    if (p.get("grant_type") === "refresh_token") return o.refreshStatus ? json({ error: "invalid_grant", error_description: "Token has been expired or revoked." }, o.refreshStatus) : json({ access_token: "fresh" });
    return json({ access_token: "sa" });
  }
  if (u.startsWith("https://openidconnect.googleapis.com")) return json({ email: "owner@gmail.test" });
  if (u.includes("searchconsole.googleapis.com")) {
    const dims = (JSON.parse(body) as { dimensions: string[] }).dimensions;
    return json({ rows: [{ keys: dims.length === 2 ? ["2026-12-05", "usa"] : ["2026-12-05", "web design usa", "usa"], clicks: 3, impressions: 40, position: 6 }] });
  }
  if (u.includes("analyticsdata.googleapis.com")) return json({ rows: [] });
  return json({}, 404);
}) as typeof fetch;

beforeAll(async () => {
  await db.$executeRawUnsafe('TRUNCATE "SearchDaily","SearchTerm","VisitDaily","SearchSync","IntegrationKey","User","Organization" CASCADE');
  org = (await db.organization.create({ data: { name: "Google Org" } })).id;
  user = (await db.user.create({ data: { organizationId: org, email: "admin@g.test", name: "Admin", passwordHash: "x" } })).id;
});
afterAll(async () => { await db.$disconnect(); });

describe("Connect with Google", () => {
  it("needs the sign-in client first and only accepts a real Google OAuth client", async () => {
    await expect(finishGoogleLogin(db, { organizationId: org, userId: user, code: "c" }, { ...D, fetch: google() })).rejects.toThrow(/sign-in client/);
    await expect(setKey(db, { organizationId: org, provider: "GOOGLE_OAUTH_CLIENT", value: '{"web":{"client_id":"abc","client_secret":"x"}}', userId: user })).rejects.toThrow(/googleusercontent/);
    const r = await setKey(db, { organizationId: org, provider: "GOOGLE_OAUTH_CLIENT", value: CLIENT, userId: user });
    expect(r.hint).toBe("123-abc");
    expect(await googleClient(db, org)).toEqual({ clientId: "123-abc.apps.googleusercontent.com", clientSecret: "GOCSPX-secret-value" });
    expect((await db.integrationKey.findFirstOrThrow({ where: { provider: "GOOGLE_OAUTH_CLIENT" } })).valueEnc).not.toContain("GOCSPX");
  });

  it("refuses a sign-in without lasting access or without both read-only scopes, and keeps nothing", async () => {
    await expect(finishGoogleLogin(db, { organizationId: org, userId: user, code: "c" }, { ...D, fetch: google({ refresh: false }) })).rejects.toThrow(/lasting sign-in/);
    await expect(finishGoogleLogin(db, { organizationId: org, userId: user, code: "c" }, { ...D, fetch: google({ scope: "openid email https://www.googleapis.com/auth/webmasters.readonly" }) })).rejects.toThrow(/tick both/);
    expect(await getKey(db, org, "GOOGLE_SIGNIN", {})).toBeUndefined();
  });

  it("keeps the refresh token encrypted with the account's email and sends the right redirect URI", async () => {
    seen.length = 0;
    expect(await finishGoogleLogin(db, { organizationId: org, userId: user, code: "the-code" }, { ...D, fetch: google() })).toBe("owner@gmail.test");
    const exchange = new URLSearchParams(seen[0].body);
    expect(exchange.get("redirect_uri")).toBe("https://hifi.test/api/integrations/google/callback");
    expect(exchange.get("code")).toBe("the-code");
    const row = await db.integrationKey.findFirstOrThrow({ where: { provider: "GOOGLE_SIGNIN" } });
    expect(row.hint).toBe("owner@gmail.test");
    expect(row.valueEnc).not.toContain("refresh-token");
  });

  it("imports with the connected account before the service account, and the dashboard counts Google as connected", async () => {
    await setKey(db, { organizationId: org, provider: "GOOGLE_SERVICE_ACCOUNT", value: SA, userId: user });
    await setKey(db, { organizationId: org, provider: "GA4_PROPERTY_ID", value: "568615470", userId: user });
    expect((await googleAuth(db, org))?.via).toBe("signin");
    seen.length = 0;
    const r = await importGoogleSearch(db, { organizationId: org, today: TODAY, fetch: google() });
    expect(r.message).not.toMatch(/failed/);
    expect(r.status).toBe("ok");
    expect(new URLSearchParams(seen[0].body).get("grant_type")).toBe("refresh_token");
    expect(seen.filter((c) => c.url.includes("searchconsole")).every((c) => c.auth === "Bearer fresh")).toBe(true);
    expect((await importAnalytics(db, { organizationId: org, today: TODAY, fetch: google() })).status).toBe("ok");
    const d = await searchGrowth(db, { organizationId: org, today: TODAY, days: 28, market: "all" });
    expect(d.sync.find((s) => s.provider === "GOOGLE_SEARCH")?.configured).toBe(true);
  });

  it("says to connect again when Google drops the sign-in", async () => {
    const r = await importGoogleSearch(db, { organizationId: org, today: TODAY, fetch: google({ refreshStatus: 400 }) });
    expect(r.status).toBe("failed");
    expect(r.message).toMatch(/Connect with Google again/);
    expect(r.message).not.toContain("refresh-token");
  });

  it("falls back to the service account when the sign-in is removed", async () => {
    await db.integrationKey.deleteMany({ where: { provider: "GOOGLE_SIGNIN" } });
    expect((await googleAuth(db, org))?.via).toBe("service_account");
  });
});
