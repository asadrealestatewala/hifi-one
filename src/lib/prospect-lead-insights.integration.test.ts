import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { runSearch, type Actor } from "./prospector";
import { usage } from "./api-budget";
import { drainWebsiteChecks, queueChecks, type Deps } from "./website-checks";
import { InsightsError, writeInsights, writeInsightsFor, cleanPoints } from "./prospect-insights";
import { enrichSearch } from "./prospect-enrich";
import { prospectExport } from "./prospect-export";
import { exportCsvText } from "./lists";
import { connectSheet, parseSheetId, sheetRows, syncSearchToSheet, SHEET_HEADER } from "./prospect-sheet";
import { setKey } from "./integration-keys";
import type { FetchLike } from "./content-ai";

process.env.SESSION_SECRET = process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32 ? process.env.SESSION_SECRET : "t".repeat(48);
const url = process.env.TEST_DATABASE_URL ?? "postgresql://hifi:hifi_local_dev@localhost:54329/hifi_one_test";
const db = new PrismaClient({ datasourceUrl: url });
const NOW = new Date("2026-12-10T10:00:00Z");
const CAPS = { monthlyUsd: 20, dailyCalls: 100 };
let org: string, other: string, mgr: Actor, agent: Actor, nobody: Actor, outsider: Actor;
const actor = (id: string, organizationId: string, perms: string[]): Actor => ({ id, organizationId, permissions: new Set(perms) });

const googlePage = (ids: number[]) => new Response(JSON.stringify({ places: ids.map((n) => ({
  id: `li${n}`, displayName: { text: `Dental ${n}` }, formattedAddress: `${n} MM Alam Road, Lahore`, internationalPhoneNumber: `+92 300 55566${String(n).padStart(2, "0")}`,
  websiteUri: n === 3 ? undefined : `https://dental${n}.example.pk`, rating: 4.1, userRatingCount: 20 + n, primaryType: "dentist",
  reviews: [{ rating: 2, text: { text: `Long wait at branch ${n}` }, authorAttribution: { displayName: `Reviewer ${n}` }, relativePublishTimeDescription: "2 weeks ago" }],
})) }), { status: 200 });

// Websites: dental1 lists its email on the home page, dental2 only on its contact page
const pages: Record<string, string> = {
  "https://dental1.example.pk": `<title>D1</title><a href="mailto:hello@dental1.example.pk">mail</a>`,
  "https://dental2.example.pk": `<title>D2</title><a href="/contact">Contact</a>`,
  "https://dental2.example.pk/contact": `<p>Email: frontdesk@dental2.example.pk</p>`,
};
const checkDeps = (): Partial<Deps> => ({
  fetchPage: vi.fn(async (u: string) => { const key = u.replace(/\/$/, ""); return { finalUrl: key, status: pages[key] ? 200 : 404, html: pages[key] ?? "", truncated: false, redirects: 0 }; }),
  pageSpeed: vi.fn(async () => ({ mobileScore: 40, seoScore: 70, fcpMs: 1, lcpMs: 1, tbtMs: 1, cls: 0, speedIndexMs: 1 })),
  psiKey: vi.fn(async () => undefined), sleep: vi.fn(async () => undefined), caps: CAPS,
});

// A stand-in for Claude: answers every business in the prompt with points, or fails
const claude = (mode: "ok" | "fail" = "ok") => vi.fn(async (_u: string, init: { body: string }) => {
  if (mode === "fail") return { ok: false, status: 500, json: async () => ({}) };
  const prompt = (JSON.parse(init.body) as { messages: { content: string }[] }).messages[0].content;
  const refs = [...prompt.matchAll(/^Business (\d+): /gm)].map((m) => Number(m[1]));
  const businesses = refs.map((ref) => ({ ref, points: [`**Dental clinic** number ${ref}.`, "Reviews mention long waits.", "Pitch SEO and web optimisation first."] }));
  return { ok: true, status: 200, json: async () => ({ stop_reason: "end_turn", usage: { input_tokens: 2000, output_tokens: 600 }, content: [{ type: "text", text: JSON.stringify({ businesses }) }] }) };
}) as unknown as FetchLike & ReturnType<typeof vi.fn>;

const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const SA = JSON.stringify({ type: "service_account", client_email: "sheets@hifi-one.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }), private_key_id: "k1" });
const SHEET = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd";
const sheetCalls: { url: string; method: string; body?: string }[] = [];
const sheetFetch = (opts: { deny?: boolean; empty?: boolean } = {}) => (async (input: string | URL | Request, init?: RequestInit) => {
  const u = String(input); sheetCalls.push({ url: u, method: init?.method ?? "GET", body: init?.body as string | undefined });
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
  if (u.startsWith("https://oauth2.googleapis.com/token")) {
    const scope = JSON.parse(Buffer.from(new URLSearchParams(String(init?.body)).get("assertion")!.split(".")[1], "base64url").toString()).scope;
    return scope === "https://www.googleapis.com/auth/spreadsheets" ? json({ access_token: "tok" }) : json({ error: "invalid_scope" }, 400);
  }
  if (opts.deny) return json({ error: { message: "The caller does not have permission" } }, 403);
  if (u.includes("?fields=")) return json({ properties: { title: "Leads 2026" }, sheets: [{ properties: { title: "Sheet1" } }] });
  if (u.includes("A1%3AA1")) return json(opts.empty === false ? { values: [["Found on"]] } : {});
  return json({});
}) as typeof fetch;

beforeAll(async () => {
  await db.$executeRawUnsafe('TRUNCATE "IntegrationKey","ProspectWebsiteCheck","ProspectSocial","ProspectorUserLimit","ProspectorSettings","ApiCall","Prospect","ProspectSearch","SaasProduct","SuppressedContact","Notification","Lead","UserRole","RolePermission","Permission","Role","User","Organization" CASCADE');
  org = (await db.organization.create({ data: { name: "Insights Org" } })).id;
  other = (await db.organization.create({ data: { name: "Other" } })).id;
  const mk = async (organizationId: string, email: string) => (await db.user.create({ data: { organizationId, email, name: email, passwordHash: "x" } })).id;
  mgr = actor(await mk(org, "m@i.test"), org, ["crm.view", "crm.view_all", "crm.edit", "prospector.use", "prospector.manage"]);
  agent = actor(await mk(org, "a@i.test"), org, ["crm.view", "crm.edit"]);
  nobody = actor(await mk(org, "n@i.test"), org, ["crm.view"]);
  outsider = actor(await mk(other, "o@i.test"), other, ["crm.view", "crm.view_all", "crm.edit", "prospector.use"]);
  await db.saasProduct.create({ data: { organizationId: org, code: "AGENTIFY", name: "Agentify ERP", businessLabel: "Real estate agency", tagline: "ERP for real estate" } });
});
afterAll(async () => { await db.$disconnect(); });

let searchId = "";
describe("search with reviews", () => {
  it("keeps up to 5 Google reviews per business and charges the Enterprise + Atmosphere price", async () => {
    const r = await runSearch(db, { actor: mgr, input: { businessType: "dentist", city: "Lahore", country: "PK", maxResults: 20 }, apiKey: "KEY", caps: CAPS, fetchImpl: vi.fn().mockResolvedValue(googlePage([1, 2, 3])) as never, now: NOW });
    searchId = r.searchId;
    expect(r).toMatchObject({ added: 3 });
    expect(r.costUsd).toBeCloseTo(0.04, 5);
    expect((await usage(db, org, "GOOGLE_PLACES", CAPS, NOW)).monthSpentUsd).toBeCloseTo(0.04, 5);
    const p = await db.prospect.findFirstOrThrow({ where: { placeId: "li1" } });
    expect(p.reviews).toEqual([{ author: "Reviewer 1", rating: 2, text: "Long wait at branch 1", when: "2 weeks ago", publishedAt: null }]);
  });
});

describe("emails from websites", () => {
  it("finds emails on the home page or the contact page and makes the best one the prospect's email", async () => {
    const ids = (await db.prospect.findMany({ where: { searchId } })).map((p) => p.id);
    await queueChecks(db, mgr, ids, { now: NOW });
    await drainWebsiteChecks(db, { organizationId: org, deps: checkDeps() });
    const byPlace = async (placeId: string) => db.prospect.findFirstOrThrow({ where: { placeId }, include: { websiteCheck: true } });
    expect(await byPlace("li1")).toMatchObject({ email: "hello@dental1.example.pk", emailSource: "WEBSITE" });
    const two = await byPlace("li2");
    expect(two).toMatchObject({ email: "frontdesk@dental2.example.pk", emailSource: "WEBSITE" });
    expect(two.websiteCheck?.emails).toBe("frontdesk@dental2.example.pk");
    expect((await byPlace("li3")).email).toBeNull(); // no website
  });
  it("never replaces an email a person typed", async () => {
    const p = await db.prospect.findFirstOrThrow({ where: { placeId: "li1" } });
    await db.prospect.update({ where: { id: p.id }, data: { email: "owner@typed.pk", emailSource: null } });
    await queueChecks(db, mgr, [p.id], { force: true, now: new Date() });
    await drainWebsiteChecks(db, { organizationId: org, deps: checkDeps() });
    expect((await db.prospect.findUniqueOrThrow({ where: { id: p.id } })).email).toBe("owner@typed.pk");
  });
});

describe("AI insights", () => {
  it("writes cleaned points for each business from its facts and reviews, and names our Solutions in the prompt", async () => {
    const f = claude();
    const ids = (await db.prospect.findMany({ where: { searchId } })).map((p) => p.id);
    const r = await writeInsights(db, { organizationId: org, ids, apiKey: "K", fetchImpl: f, now: NOW });
    expect(r).toMatchObject({ written: 3, failed: 0, skipped: 0, error: null });
    expect(r.costUsd).toBeGreaterThan(0);
    const body = JSON.parse((f.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(body.output_config.effort).toBe("low");
    expect(body.messages[0].content).toContain("Agentify ERP (for Real estate agency: ERP for real estate)");
    expect(body.messages[0].content).toContain("Long wait at branch 2");
    const p = await db.prospect.findFirstOrThrow({ where: { placeId: "li2" } });
    const pts = p.insights as string[];
    expect(pts[0]).toMatch(/^Dental clinic number \d\.$/); // markdown stars removed
    expect(pts.slice(1)).toEqual(["Reviews mention long waits.", "Pitch SEO and web optimisation first."]);
  });
  it("skips insights written in the last month unless forced", async () => {
    const ids = (await db.prospect.findMany({ where: { searchId } })).map((p) => p.id);
    expect(await writeInsights(db, { organizationId: org, ids, apiKey: "K", fetchImpl: claude(), now: NOW })).toMatchObject({ written: 0, skipped: 3 });
    expect(await writeInsights(db, { organizationId: org, ids, apiKey: "K", fetchImpl: claude(), now: NOW, force: true })).toMatchObject({ written: 3 });
  });
  it("reports a Claude failure in plain words and keeps the earlier points", async () => {
    const ids = (await db.prospect.findMany({ where: { searchId } })).map((p) => p.id);
    const r = await writeInsights(db, { organizationId: org, ids, apiKey: "K", fetchImpl: claude("fail"), force: true, now: NOW });
    expect(r).toMatchObject({ written: 0, failed: 3 });
    expect(r.error).toMatch(/Claude returned an error/);
    expect((await db.prospect.findFirstOrThrow({ where: { placeId: "li1" } })).insights).not.toBeNull();
  });
  it("needs the Anthropic key", async () => {
    await expect(writeInsights(db, { organizationId: org, ids: [], fetchImpl: claude() })).rejects.toThrow(InsightsError);
  });
  it("is denied to people without search or manager access, and never touches another organization's prospects", async () => {
    const ids = (await db.prospect.findMany({ where: { searchId } })).map((p) => p.id);
    await expect(writeInsightsFor(db, nobody, ids, { apiKey: "K", fetchImpl: claude() })).rejects.toThrow(/access/);
    expect(await writeInsightsFor(db, outsider, ids, { apiKey: "K", fetchImpl: claude(), force: true })).toMatchObject({ written: 0, skipped: 0 });
  });
  it("cleans markdown, numbering and empty points, at most five", () => {
    expect(cleanPoints(["1. **Bold** point", "- dash", "", "x", "a b c d", "e f g h", "i j k l", "m n o p"])).toEqual(["Bold point", "dash", "a b c d", "e f g h", "i j k l"]);
  });
});

describe("CSV export", () => {
  it("has the email and AI insights, and an agent exports only their own prospects", async () => {
    const all = await exportCsvText(prospectExport(db, mgr, { search: searchId }));
    expect(all).toContain("frontdesk@dental2.example.pk");
    expect(all).toContain("Reviews mention long waits.");
    expect(all.trim().split("\r\n")).toHaveLength(4);
    const own = await exportCsvText(prospectExport(db, agent, {}));
    expect(own.trim().split("\r\n")).toHaveLength(1); // header only: nothing assigned to them
    const p = await db.prospect.findFirstOrThrow({ where: { placeId: "li1" } });
    await db.prospect.update({ where: { id: p.id }, data: { assignedToId: agent.id, status: "ASSIGNED" } });
    expect((await exportCsvText(prospectExport(db, agent, {}))).trim().split("\r\n")).toHaveLength(2);
  });
});

describe("Google Sheet copy", () => {
  it("reads the Sheet ID from a link", () => {
    expect(parseSheetId(`https://docs.google.com/spreadsheets/d/${SHEET}/edit#gid=0`)).toBe(SHEET);
    expect(parseSheetId("https://example.com/sheet")).toBeNull();
  });
  it("needs the service account, explains a missing share, then connects and writes the header to an empty tab", async () => {
    await expect(connectSheet(db, { organizationId: org, link: `https://docs.google.com/spreadsheets/d/${SHEET}/edit`, fetch: sheetFetch() })).rejects.toThrow(/service account is saved/);
    await setKey(db, { organizationId: org, provider: "GOOGLE_SERVICE_ACCOUNT", value: SA, userId: mgr.id });
    await expect(connectSheet(db, { organizationId: org, link: `https://docs.google.com/spreadsheets/d/${SHEET}/edit`, fetch: sheetFetch({ deny: true }) })).rejects.toThrow(/sheets@hifi-one.iam.gserviceaccount.com as Editor/);
    sheetCalls.length = 0;
    const r = await connectSheet(db, { organizationId: org, link: `https://docs.google.com/spreadsheets/d/${SHEET}/edit`, fetch: sheetFetch() });
    expect(r).toEqual({ title: "Leads 2026", tab: "Sheet1" });
    const put = sheetCalls.find((c) => c.method === "PUT");
    expect(JSON.parse(put!.body!).values[0]).toEqual(SHEET_HEADER);
    expect(await db.prospectorSettings.findUniqueOrThrow({ where: { organizationId: org } })).toMatchObject({ sheetId: SHEET, sheetTab: "Sheet1", sheetError: null });
  });
  it("adds a search's rows once, with formulas defused, and keeps a failure for managers to see", async () => {
    const p = await db.prospect.findFirstOrThrow({ where: { placeId: "li3" } });
    await db.prospect.update({ where: { id: p.id }, data: { name: "=HYPERLINK(\"x\")" } });
    const rows = await sheetRows(db, org, searchId);
    expect(rows).toHaveLength(3);
    expect(rows.some((r) => r[2] === "'=HYPERLINK(\"x\")")).toBe(true);
    const failed = await syncSearchToSheet(db, { organizationId: org, searchId, fetch: sheetFetch({ deny: true }) });
    expect(failed.status).toBe("failed");
    expect((await db.prospectorSettings.findUniqueOrThrow({ where: { organizationId: org } })).sheetError).toMatch(/Editor/);
    sheetCalls.length = 0;
    expect(await syncSearchToSheet(db, { organizationId: org, searchId, fetch: sheetFetch(), now: NOW })).toMatchObject({ status: "ok", rows: 3 });
    expect(sheetCalls.some((c) => c.method === "POST" && c.url.includes(":append"))).toBe(true);
    expect((await db.prospectorSettings.findUniqueOrThrow({ where: { organizationId: org } })).sheetError).toBeNull();
    expect(await syncSearchToSheet(db, { organizationId: org, searchId, fetch: sheetFetch() })).toMatchObject({ status: "ok", rows: 0 }); // never twice
  });
});

describe("after a search", () => {
  it("finds emails, writes insights and copies to the Sheet in one run, and records what happened", async () => {
    const r2 = await runSearch(db, { actor: mgr, input: { businessType: "dentist", city: "Karachi", country: "PK", maxResults: 20 }, apiKey: "KEY", caps: CAPS, fetchImpl: vi.fn().mockResolvedValue(googlePage([11, 12])) as never, now: NOW });
    await setKey(db, { organizationId: org, provider: "ANTHROPIC", value: "sk-ant-api03-test-key-0123456789abcdef", userId: mgr.id });
    pages["https://dental11.example.pk"] = `<a href="mailto:hi@dental11.example.pk">x</a>`;
    const r = await enrichSearch(db, { actor: mgr, searchId: r2.searchId, deps: { checks: checkDeps(), claudeFetch: claude(), sheetFetch: sheetFetch(), now: NOW } });
    expect(r.status).toBe("DONE");
    expect(r.note).toMatch(/Emails found for 1 of 2 businesses/);
    expect(r.note).toMatch(/AI insights written for 2/);
    expect(r.note).toMatch(/2 rows added to the Google Sheet/);
    expect(await db.prospectSearch.findUniqueOrThrow({ where: { id: r2.searchId } })).toMatchObject({ enrichStatus: "DONE" });
    expect(await db.prospect.count({ where: { searchId: r2.searchId, insights: { not: undefined }, insightsAt: { not: null } } })).toBe(2);
  });
});
