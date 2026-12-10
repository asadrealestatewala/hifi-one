import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { setKey } from "./integration-keys";
import { importAnalytics, importBing, importGoogleSearch, importSearchData } from "./search-import";
import { searchGrowth, sendSearchWeekly } from "./search-growth";
import { ROLE_DEFS as ROLES } from "./permissions";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://hifi:hifi_local_dev@localhost:54329/hifi_one_test";
const db = new PrismaClient({ datasourceUrl: url });
process.env.SESSION_SECRET = process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32 ? process.env.SESSION_SECRET : "t".repeat(48);
const TODAY = "2026-12-10";
let org: string, user: string, stage: string, won: string, source: string;

const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const SA = JSON.stringify({ type: "service_account", client_email: "search@hifi-one.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }), private_key_id: "abc123" });

// A stand-in for Google and Bing: checks the signed token request, then answers each API with fixed rows
const calls: string[] = [];
const fakeFetch = (fail?: { match: string; status: number; body: string }) => (async (input: string | URL | Request, init?: RequestInit) => {
  const u = String(input); calls.push(u);
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
  if (fail && u.includes(fail.match)) return new Response(fail.body, { status: fail.status });
  if (u.startsWith("https://oauth2.googleapis.com/token")) {
    const jwt = new URLSearchParams(String(init?.body)).get("assertion")!;
    const [h, c, s] = jwt.split(".");
    expect(crypto.verify("RSA-SHA256", Buffer.from(`${h}.${c}`), publicKey, Buffer.from(s, "base64url"))).toBe(true);
    expect(JSON.parse(Buffer.from(c, "base64url").toString()).scope).toContain("webmasters.readonly");
    return json({ access_token: "tok" });
  }
  if (u.includes("searchconsole.googleapis.com")) {
    const dims = (JSON.parse(String(init?.body)) as { dimensions: string[] }).dimensions;
    if (dims.length === 2) return json({ rows: [{ keys: ["2026-12-05", "usa"], clicks: 10, impressions: 200, position: 8.4 }, { keys: ["2026-12-05", "gbr"], clicks: 4, impressions: 100, position: 12 }, { keys: ["2026-12-06", "usa"], clicks: 6, impressions: 150, position: 7 }] });
    if (dims[1] === "query") return json({ rows: [{ keys: ["2026-12-05", "affordable website design", "usa"], clicks: 5, impressions: 60, position: 6 }, { keys: ["2026-12-05", "web design agency uk", "gbr"], clicks: 2, impressions: 40, position: 9 }] });
    return json({ rows: [{ keys: ["2026-12-05", "https://hifimarketing.co/site/us", "usa"], clicks: 7, impressions: 90, position: 5 }] });
  }
  if (u.includes("analyticsdata.googleapis.com")) return json({ rows: [
    { dimensionValues: [{ value: "20261205" }, { value: "United States" }, { value: "chatgpt.com" }, { value: "referral" }], metricValues: [{ value: "3" }, { value: "3" }, { value: "2" }] },
    { dimensionValues: [{ value: "20261205" }, { value: "United Kingdom" }, { value: "google" }, { value: "organic" }], metricValues: [{ value: "9" }, { value: "8" }, { value: "6" }] },
  ] });
  if (u.includes("GetRankAndTrafficStats")) return json({ d: [{ Date: "/Date(1796774400000)/", Clicks: 3, Impressions: 50 }] });
  if (u.includes("GetQueryStats")) return json({ d: [{ Date: "/Date(1796774400000)/", Query: "hifi marketing", Clicks: 2, Impressions: 10, AvgImpressionPosition: 1.2 }] });
  if (u.includes("GetPageStats")) return json({ d: [] });
  return json({}, 404);
}) as typeof fetch;

beforeAll(async () => {
  await db.$executeRawUnsafe('TRUNCATE "SearchDaily","SearchTerm","VisitDaily","SearchSync","IntegrationKey","EmailMessage","Notification","LeadActivity","Lead","LeadSource","PipelineStage","User","Organization" CASCADE');
  org = (await db.organization.create({ data: { name: "Search Org" } })).id;
  user = (await db.user.create({ data: { organizationId: org, email: "owner@s.test", name: "Asad Owner", passwordHash: "x" } })).id;
  stage = (await db.pipelineStage.create({ data: { organizationId: org, name: "New", sortOrder: 1 } })).id;
  won = (await db.pipelineStage.create({ data: { organizationId: org, name: "Won", sortOrder: 9, isWon: true } })).id;
  source = (await db.leadSource.create({ data: { organizationId: org, name: "Company website (contact form)", keyHash: "h-search-test" } })).id;
});
afterAll(async () => { await db.$disconnect(); });

describe("search import", () => {
  it("shows every service as not connected until its key is saved, and stores nothing", async () => {
    const r = await importSearchData(db, { organizationId: org, today: TODAY, fetch: fakeFetch() });
    expect(r.map((x) => x.status)).toEqual(["not_configured", "not_configured", "not_configured"]);
    expect(await db.searchSync.count()).toBe(0);
    const d = await searchGrowth(db, { organizationId: org, today: TODAY, days: 28, market: "all" });
    expect(d.sync.every((s) => !s.configured)).toBe(true);
  });

  it("only accepts a real service account key file and a numeric property ID", async () => {
    await expect(setKey(db, { organizationId: org, provider: "GOOGLE_SERVICE_ACCOUNT", value: '{"type":"user"}', userId: user })).rejects.toThrow(/service account/);
    await expect(setKey(db, { organizationId: org, provider: "GA4_PROPERTY_ID", value: "G-ABC123", userId: user })).rejects.toThrow(/digits/);
    const r = await setKey(db, { organizationId: org, provider: "GOOGLE_SERVICE_ACCOUNT", value: SA, userId: user });
    expect(r.hint).toBe("search");
    expect((await db.integrationKey.findFirstOrThrow({ where: { provider: "GOOGLE_SERVICE_ACCOUNT" } })).valueEnc).not.toContain("PRIVATE KEY");
    await setKey(db, { organizationId: org, provider: "GA4_PROPERTY_ID", value: "512345678", userId: user });
    await setKey(db, { organizationId: org, provider: "BING_WEBMASTER", value: "0123456789abcdef0123456789abcdef", userId: user });
  });

  it("brings in Search Console, Analytics and Bing with a signed read-only token, and replaces the window on the next run", async () => {
    for (let i = 0; i < 2; i++) {
      const r = await importSearchData(db, { organizationId: org, today: TODAY, fetch: fakeFetch() });
      expect(r.map((x) => x.status)).toEqual(["ok", "ok", "ok"]);
    }
    expect(await db.searchDaily.count({ where: { engine: "GOOGLE" } })).toBe(3);
    expect(await db.searchDaily.findFirst({ where: { engine: "BING" } })).toMatchObject({ date: "2026-12-09", country: "all", clicks: 3 });
    expect(await db.searchTerm.count({ where: { engine: "GOOGLE", kind: "QUERY" } })).toBe(2);
    expect(await db.visitDaily.findFirst({ where: { source: "chatgpt.com" } })).toMatchObject({ date: "2026-12-05", country: "United States", sessions: 3 });
    expect((await db.searchSync.findMany()).every((s) => s.lastOkAt && !s.lastError)).toBe(true);
    expect(calls.some((c) => c.includes(encodeURIComponent("sc-domain:hifimarketing.co")))).toBe(true);
  });

  it("keeps the last good figures and records a plain reason when a service refuses", async () => {
    const r = await importGoogleSearch(db, { organizationId: org, today: TODAY, fetch: fakeFetch({ match: "searchconsole", status: 403, body: '{"error":{"message":"User does not have sufficient permission"}}' }) });
    expect(r.status).toBe("failed");
    expect(r.message).toMatch(/Add its email as a user/);
    expect(await db.searchDaily.count({ where: { engine: "GOOGLE" } })).toBe(3);
    const s = await db.searchSync.findUniqueOrThrow({ where: { organizationId_provider: { organizationId: org, provider: "GOOGLE_SEARCH" } } });
    expect(s.lastError).toMatch(/Search Console/);
    expect(s.lastOkAt).not.toBeNull();
    expect((await importAnalytics(db, { organizationId: org, today: TODAY, fetch: fakeFetch({ match: "analyticsdata", status: 403, body: "{}" }) })).message).toMatch(/Viewer/);
    expect((await importBing(db, { organizationId: org, today: TODAY, fetch: fakeFetch({ match: "bing.com", status: 401, body: "{}" }) })).message).toMatch(/Bing refused/);
    await importSearchData(db, { organizationId: org, today: TODAY, fetch: fakeFetch() });
  });
});

describe("search growth dashboard", () => {
  beforeAll(async () => {
    const lead = (name: string, country: string | null, utmSource: string | null, utmMedium: string | null, landingUrl: string | null, opts: { at?: string; won?: boolean; sourceId?: string | null } = {}) =>
      db.lead.create({ data: { organizationId: org, name, country, utmSource, utmMedium, landingUrl, leadSourceId: opts.sourceId === undefined ? source : opts.sourceId, stageId: opts.won ? won : stage, createdAt: new Date(`${opts.at ?? "2026-12-05"}T10:00:00Z`) } });
    await lead("US via ChatGPT", "United States", "chatgpt", "ai", "https://hifimarketing.co/site/us", { won: true });
    await lead("UK via Google", "United Kingdom", "google", "organic", "https://hifimarketing.co/site/services/seo-services");
    await lead("UK direct", "United Kingdom", "direct", "direct", "https://hifimarketing.co/site/us");
    await lead("Pakistan", "Pakistan", "google", "organic", null);
    await lead("Old US", "United States", "google", "organic", null, { at: "2026-11-01" });
    await lead("Typed in by staff", "United States", null, null, null, { sourceId: null });
  });

  it("counts website leads by country, channel and source, with the period before for comparison", async () => {
    const d = await searchGrowth(db, { organizationId: org, today: TODAY, days: 28, market: "all" });
    expect(d.leads.now).toBe(4);
    expect(d.leads.before).toBe(1);
    expect(d.leads.byCountry).toEqual({ us: 1, uk: 2, other: 1, unknown: 0 });
    expect(d.leads.byChannel.find((c) => c.key === "ai")?.now).toBe(1);
    expect(d.leads.bySource[0]).toEqual({ label: "Google", n: 2 });
    expect(d.won.count).toBe(1);
    expect(d.pages[0]).toMatchObject({ path: "/site/us", leads: 2, clicks: 7 });
    expect(d.visits.ai).toEqual([{ label: "ChatGPT", n: 3 }]);
    expect(d.search.clicks.now).toBe(23);
  });

  it("narrows everything to the USA or the UK", async () => {
    const us = await searchGrowth(db, { organizationId: org, today: TODAY, days: 28, market: "us" });
    expect(us.leads.now).toBe(1);
    expect(us.search.clicks.now).toBe(16);
    expect(us.search.position.now).toBe(7.8);
    expect(us.search.queries.map((q) => q.term)).toEqual(["affordable website design"]);
    const uk = await searchGrowth(db, { organizationId: org, today: TODAY, days: 28, market: "uk" });
    expect(uk.leads.now).toBe(2);
    expect(uk.visits.sessions.now).toBe(9);
    expect(uk.visits.ai).toEqual([]);
  });

  it("emails a weekly summary to each person who may see it", async () => {
    const sent: Record<string, string>[] = [];
    const r = await sendSearchWeekly(db, { organizationId: org, today: "2026-12-07" }, { link: "https://x/sales/search", usersWith: async () => [user], send: async (_to, _id, vars) => { sent.push(vars); }, notify: async () => undefined });
    expect(r.sent).toBe(1);
    expect(sent[0]).toMatchObject({ first_name: "Asad", leads_count: "4", leads_us: "1", leads_uk: "2" });
    expect(sent[0].ai_visits).toBe("ChatGPT 3");
  });

  it("only owners and marketing leadership hold the permission by default", () => {
    const holders = ROLES.filter((r) => r.permissions === "ALL" || (r.permissions as readonly string[]).includes("search.view")).map((r) => r.key).sort();
    expect(holders).toEqual(["CEO", "CMO", "SUPER_ADMIN"]);
  });
});
