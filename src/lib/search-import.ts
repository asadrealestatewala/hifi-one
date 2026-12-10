// Daily import of search and visit figures for the Search growth dashboard:
// - Google Search Console (clicks, impressions, position; by day and country; top search terms and pages),
// - Google Analytics 4 (sessions by day, country and source / medium, so ChatGPT, Perplexity and other referrers show),
// - Bing Webmaster Tools (clicks and impressions by day; search terms and pages).
// Google is read with a service account (read-only scopes) whose JSON key is saved in Settings > Integrations; Bing with its API key.
// Nothing is shown as connected unless its key exists and the last import worked (SearchSync). The last 10 days are replaced each run,
// because Google finalises its figures two to three days late. Free of Next.js imports; `fetch` is injectable for tests.
import crypto from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { getKey } from "./integration-keys";

type Db = PrismaClient;
type Fetch = typeof fetch;
export type ImportResult = { provider: "GOOGLE_SEARCH" | "GOOGLE_ANALYTICS" | "BING"; status: "ok" | "not_configured" | "failed"; rows: number; message: string };

export const WINDOW_DAYS = 10;
export const SEARCH_CONSOLE_SITE = () => process.env.SEARCH_CONSOLE_SITE?.trim() || "sc-domain:hifimarketing.co";
export const BING_SITE = () => process.env.BING_SITE_URL?.trim() || "https://hifimarketing.co/";
const SCOPES = "https://www.googleapis.com/auth/webmasters.readonly https://www.googleapis.com/auth/analytics.readonly";
const TERMS_PER_DAY = 300; // most-seen terms kept per day and kind, besides every term that got a click

const day = (d: Date) => d.toISOString().slice(0, 10);
export const windowDates = (today: string, days = WINDOW_DAYS) => ({ start: day(new Date(Date.parse(`${today}T00:00:00Z`) - days * 86_400_000)), end: today });
const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");

export class ImportError extends Error {}

// A short, safe reason for the settings and dashboard screens: never the key, never a whole response
export function explain(status: number, body: string, service: "Search Console" | "Analytics" | "Bing"): string {
  const msg = (() => { try { const j = JSON.parse(body) as { error?: { message?: string } | string; error_description?: string; Message?: string }; return typeof j.error === "string" ? `${j.error}${j.error_description ? `: ${j.error_description}` : ""}` : j.error?.message ?? j.Message ?? ""; } catch { return ""; } })().slice(0, 200);
  if (status === 401 || /invalid_grant|invalid_client/.test(msg)) return `${service} refused the sign-in. The service account key may have been deleted in Google Cloud: create a new JSON key and save it again.`;
  if (status === 403 && service === "Search Console") return `Search Console says the service account has no access to ${SEARCH_CONSOLE_SITE()}. Add its email as a user (Restricted is enough) under Settings → Users and permissions, and check the API is enabled.${msg ? ` (${msg})` : ""}`;
  if (status === 403 && service === "Analytics") return `Analytics says the service account has no access to this property. Add its email as a Viewer under Admin → Property access management, and enable the Google Analytics Data API.${msg ? ` (${msg})` : ""}`;
  if (service === "Bing" && (status === 401 || status === 403 || /Invalid.*key|NotAuthorized/i.test(msg))) return "Bing refused the API key. Create a new one in Bing Webmaster Tools (Settings → API access) and save it again.";
  return `${service} answered ${status}${msg ? `: ${msg}` : ""}`;
}

export async function googleToken(serviceAccountJson: string, f: Fetch = fetch, now = Date.now(), scope = SCOPES): Promise<string> {
  const sa = JSON.parse(serviceAccountJson) as { client_email: string; private_key: string };
  const iat = Math.floor(now / 1000);
  const unsigned = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(JSON.stringify({ iss: sa.client_email, scope, aud: "https://oauth2.googleapis.com/token", iat, exp: iat + 3600 }))}`;
  const sig = crypto.sign("RSA-SHA256", Buffer.from(unsigned), sa.private_key);
  const r = await f("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${b64url(sig)}` }).toString(),
  });
  const text = await r.text();
  if (!r.ok) throw new ImportError(explain(r.status, text, "Search Console"));
  return (JSON.parse(text) as { access_token: string }).access_token;
}

async function call(f: Fetch, url: string, init: RequestInit, service: "Search Console" | "Analytics" | "Bing") {
  const r = await f(url, { ...init, signal: AbortSignal.timeout(60_000) });
  const text = await r.text();
  if (!r.ok) throw new ImportError(explain(r.status, text, service));
  return JSON.parse(text) as unknown;
}

async function record(db: Db, organizationId: string, r: ImportResult, now: Date) {
  if (r.status === "not_configured") return r;
  await db.searchSync.upsert({
    where: { organizationId_provider: { organizationId, provider: r.provider } },
    update: { lastRunAt: now, ...(r.status === "ok" ? { lastOkAt: now, lastError: null, rows: r.rows } : { lastError: r.message.slice(0, 500) }) },
    create: { organizationId, provider: r.provider, lastRunAt: now, lastOkAt: r.status === "ok" ? now : null, lastError: r.status === "ok" ? null : r.message.slice(0, 500), rows: r.status === "ok" ? r.rows : 0 },
  });
  return r;
}

type Row = { keys: string[]; clicks: number; impressions: number; position: number };

// Keep every term with a click, plus the most-seen ones per day
export function keepTerms(rows: Row[], perDay = TERMS_PER_DAY): Row[] {
  const byDay = new Map<string, Row[]>();
  for (const r of rows) { const d = r.keys[0]; if (!byDay.has(d)) byDay.set(d, []); byDay.get(d)!.push(r); }
  const out: Row[] = [];
  for (const list of byDay.values()) {
    list.sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);
    out.push(...list.filter((r, i) => r.clicks > 0 || i < perDay));
  }
  return out;
}

export async function importGoogleSearch(db: Db, p: { organizationId: string; today: string; now?: Date; fetch?: Fetch }): Promise<ImportResult> {
  const now = p.now ?? new Date(), f = p.fetch ?? fetch;
  const sa = await getKey(db, p.organizationId, "GOOGLE_SERVICE_ACCOUNT");
  if (!sa) return { provider: "GOOGLE_SEARCH", status: "not_configured", rows: 0, message: "No Google service account saved in Settings → Integrations." };
  const { start, end } = windowDates(p.today);
  try {
    const token = await googleToken(sa, f, now.getTime());
    const url = `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(SEARCH_CONSOLE_SITE())}/searchAnalytics/query`;
    const q = async (dimensions: string[]) => ((await call(f, url, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ startDate: start, endDate: end, dimensions, rowLimit: 25000, dataState: "all" }) }, "Search Console")) as { rows?: Row[] }).rows ?? [];
    const [daily, queries, pages] = [await q(["date", "country"]), keepTerms(await q(["date", "query", "country"])), keepTerms(await q(["date", "page", "country"]))];
    const org = p.organizationId, E = "GOOGLE";
    const pos = (x: number) => Math.round(x * 10) / 10;
    await db.$transaction([
      db.searchDaily.deleteMany({ where: { organizationId: org, engine: E, date: { gte: start, lte: end } } }),
      db.searchDaily.createMany({ data: daily.map((r) => ({ organizationId: org, engine: E, date: r.keys[0], country: r.keys[1].toLowerCase().slice(0, 8), clicks: r.clicks, impressions: r.impressions, position: pos(r.position) })), skipDuplicates: true }),
      db.searchTerm.deleteMany({ where: { organizationId: org, engine: E, date: { gte: start, lte: end } } }),
      db.searchTerm.createMany({ data: [...queries.map((r) => ["QUERY", r] as const), ...pages.map((r) => ["PAGE", r] as const)].map(([kind, r]) => ({ organizationId: org, engine: E, date: r.keys[0], kind, term: r.keys[1].slice(0, 500), country: r.keys[2].toLowerCase().slice(0, 8), clicks: r.clicks, impressions: r.impressions, position: pos(r.position) })), skipDuplicates: true }),
    ]);
    return record(db, org, { provider: "GOOGLE_SEARCH", status: "ok", rows: daily.length + queries.length + pages.length, message: `${start} to ${end}: ${daily.length} day and country rows, ${queries.length} search terms, ${pages.length} pages` }, now);
  } catch (e) {
    return record(db, p.organizationId, { provider: "GOOGLE_SEARCH", status: "failed", rows: 0, message: e instanceof ImportError ? e.message : `Search Console import failed: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300) }, now);
  }
}

export async function importAnalytics(db: Db, p: { organizationId: string; today: string; now?: Date; fetch?: Fetch }): Promise<ImportResult> {
  const now = p.now ?? new Date(), f = p.fetch ?? fetch;
  const [sa, property] = await Promise.all([getKey(db, p.organizationId, "GOOGLE_SERVICE_ACCOUNT"), getKey(db, p.organizationId, "GA4_PROPERTY_ID")]);
  if (!sa || !property) return { provider: "GOOGLE_ANALYTICS", status: "not_configured", rows: 0, message: !sa ? "No Google service account saved in Settings → Integrations." : "No Analytics property ID saved in Settings → Integrations." };
  const { start, end } = windowDates(p.today);
  try {
    const token = await googleToken(sa, f, now.getTime());
    const body = { dateRanges: [{ startDate: start, endDate: end }], dimensions: ["date", "country", "sessionSource", "sessionMedium"].map((name) => ({ name })), metrics: ["sessions", "totalUsers", "engagedSessions"].map((name) => ({ name })), limit: 100000 };
    const res = (await call(f, `https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(property)}:runReport`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }, "Analytics")) as { rows?: { dimensionValues: { value: string }[]; metricValues: { value: string }[] }[] };
    const rows = (res.rows ?? []).map((r) => {
      const [d, country, source, medium] = r.dimensionValues.map((v) => v.value);
      const [sessions, users, engaged] = r.metricValues.map((v) => Number(v.value) || 0);
      return { organizationId: p.organizationId, date: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, country: (country || "(not set)").slice(0, 80), source: (source || "(direct)").slice(0, 120), medium: (medium || "(none)").slice(0, 80), sessions, users, engaged };
    });
    await db.$transaction([
      db.visitDaily.deleteMany({ where: { organizationId: p.organizationId, date: { gte: start, lte: end } } }),
      db.visitDaily.createMany({ data: rows, skipDuplicates: true }),
    ]);
    return record(db, p.organizationId, { provider: "GOOGLE_ANALYTICS", status: "ok", rows: rows.length, message: `${start} to ${end}: ${rows.length} rows` }, now);
  } catch (e) {
    return record(db, p.organizationId, { provider: "GOOGLE_ANALYTICS", status: "failed", rows: 0, message: e instanceof ImportError ? e.message : `Analytics import failed: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300) }, now);
  }
}

// Bing gives dates as "/Date(1733788800000)/" or "/Date(1733788800000-0800)/"
export const bingDate = (v: string) => { const m = /\/Date\((-?\d+)/.exec(v ?? ""); return m ? day(new Date(Number(m[1]))) : null; };

export async function importBing(db: Db, p: { organizationId: string; today: string; now?: Date; fetch?: Fetch }): Promise<ImportResult> {
  const now = p.now ?? new Date(), f = p.fetch ?? fetch;
  const key = await getKey(db, p.organizationId, "BING_WEBMASTER");
  if (!key) return { provider: "BING", status: "not_configured", rows: 0, message: "No Bing Webmaster Tools API key saved in Settings → Integrations." };
  try {
    const get = async (method: string) => ((await call(f, `https://ssl.bing.com/webmaster/api.svc/json/${method}?siteUrl=${encodeURIComponent(BING_SITE())}&apikey=${encodeURIComponent(key)}`, { method: "GET" }, "Bing")) as { d?: Record<string, unknown>[] }).d ?? [];
    const traffic = await get("GetRankAndTrafficStats");
    const [queries, pages] = [await get("GetQueryStats"), await get("GetPageStats")];
    const org = p.organizationId, E = "BING";
    const daily = traffic.flatMap((r) => { const d = bingDate(String(r.Date)); return d ? [{ organizationId: org, engine: E, date: d, country: "all", clicks: Number(r.Clicks) || 0, impressions: Number(r.Impressions) || 0, position: 0 }] : []; });
    const terms = (kind: "QUERY" | "PAGE", list: Record<string, unknown>[]) => list.flatMap((r) => { const d = bingDate(String(r.Date)); const term = String(r.Query ?? "").slice(0, 500); return d && term ? [{ organizationId: org, engine: E, date: d, kind, term, country: "all", clicks: Number(r.Clicks) || 0, impressions: Number(r.Impressions) || 0, position: Math.round((Number(r.AvgImpressionPosition) || 0) * 10) / 10 }] : []; });
    const termRows = [...terms("QUERY", queries), ...terms("PAGE", pages)];
    const dates = [...new Set([...daily, ...termRows].map((r) => r.date))];
    await db.$transaction([
      db.searchDaily.deleteMany({ where: { organizationId: org, engine: E, date: { in: dates } } }),
      db.searchDaily.createMany({ data: daily, skipDuplicates: true }),
      db.searchTerm.deleteMany({ where: { organizationId: org, engine: E, date: { in: dates } } }),
      db.searchTerm.createMany({ data: termRows, skipDuplicates: true }),
    ]);
    return record(db, org, { provider: "BING", status: "ok", rows: daily.length + termRows.length, message: `${daily.length} days, ${termRows.length} search terms and pages` }, now);
  } catch (e) {
    return record(db, p.organizationId, { provider: "BING", status: "failed", rows: 0, message: e instanceof ImportError ? e.message : `Bing import failed: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300) }, now);
  }
}

export async function importSearchData(db: Db, p: { organizationId: string; today: string; now?: Date; fetch?: Fetch }) {
  const results = [await importGoogleSearch(db, p), await importAnalytics(db, p), await importBing(db, p)];
  return results;
}
