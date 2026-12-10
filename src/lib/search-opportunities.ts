// Content ideas for the weekly page work (search growth Phase 4): the searches Google already shows the website for in the USA and UK,
// where a new or better page could win clicks, and the pages that are slipping. Read from the daily import (SearchTerm) and from website
// leads (first page only, never names or contact details). Shown on the Search growth dashboard and served to the weekly content run
// through a private feed (/api/search/feed) that needs the SEARCH_FEED_TOKEN key. Free of Next.js imports so it can be tested.
import crypto from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { getKey } from "./integration-keys";
import { addDays } from "./search-growth";

type Db = PrismaClient;
export type FeedMarket = "us" | "uk";
const GSC: Record<FeedMarket, string> = { us: "usa", uk: "gbr" };

// Thresholds: a term needs to have been seen this often in 28 days to be worth a page; a page must lose this many places to count as slipping
export const MIN_IMPRESSIONS = 10;
export const SLIP_PLACES = 2;
export const MIN_PAGE_IMPRESSIONS = 20;

export type Idea = { term: string; impressions: number; clicks: number; position: number; action: "strengthen" | "new_page" };
export type Slipping = { path: string; positionNow: number; positionBefore: number; clicksNow: number; clicksBefore: number; impressions: number };

const round = (v: number) => Math.round(v * 10) / 10;
const pathOf = (u: string) => { try { return new URL(u).pathname; } catch { return u; } };

type Row = { term: string; clicks: number; impressions: number; position: number };
function group(rows: Row[], key: (t: string) => string = (t) => t) {
  const g = new Map<string, { term: string; clicks: number; impressions: number; posW: number }>();
  for (const r of rows) {
    const k = key(r.term); const v = g.get(k) ?? { term: k, clicks: 0, impressions: 0, posW: 0 };
    v.clicks += r.clicks; v.impressions += r.impressions; v.posW += r.position * r.impressions; g.set(k, v);
  }
  return new Map([...g].map(([k, v]) => [k, { term: v.term, clicks: v.clicks, impressions: v.impressions, position: v.impressions ? round(v.posW / v.impressions) : 0 }]));
}

// Searches shown at least MIN_IMPRESSIONS times and not already in the top 3. Up to 15 on page one or two: strengthen the page that ranks;
// further down: a page written for the search could rank. Most seen first.
export function contentIdeas(rows: Row[], limit = 25): Idea[] {
  return [...group(rows).values()]
    .filter((t) => t.impressions >= MIN_IMPRESSIONS && t.position > 3)
    .map((t) => ({ ...t, action: (t.position <= 15 ? "strengthen" : "new_page") as Idea["action"] }))
    .sort((a, b) => b.impressions - a.impressions || a.position - b.position)
    .slice(0, limit);
}

// Pages whose average Google position fell by SLIP_PLACES or more between the 28 days before and the last 28 days
export function slippingPages(now: Row[], before: Row[], limit = 15): Slipping[] {
  const a = group(now, pathOf), b = group(before, pathOf);
  const out: Slipping[] = [];
  for (const [path, n] of a) {
    const p = b.get(path);
    if (!p || n.impressions < MIN_PAGE_IMPRESSIONS || !p.impressions) continue;
    if (n.position - p.position >= SLIP_PLACES) out.push({ path, positionNow: n.position, positionBefore: p.position, clicksNow: n.clicks, clicksBefore: p.clicks, impressions: n.impressions });
  }
  return out.sort((x, y) => (y.positionNow - y.positionBefore) - (x.positionNow - x.positionBefore)).slice(0, limit);
}

export async function searchOpportunities(db: Db, p: { organizationId: string; today: string }) {
  const from = addDays(p.today, -27), prevFrom = addDays(p.today, -55), prevTo = addDays(p.today, -28);
  const rows = await db.searchTerm.findMany({ where: { organizationId: p.organizationId, engine: "GOOGLE", date: { gte: prevFrom, lte: p.today }, country: { in: Object.values(GSC) } }, select: { kind: true, term: true, country: true, date: true, clicks: true, impressions: true, position: true } });
  const markets = {} as Record<FeedMarket, { ideas: Idea[]; slipping: Slipping[] }>;
  for (const m of ["us", "uk"] as const) {
    const mine = rows.filter((r) => r.country === GSC[m]);
    const cur = mine.filter((r) => r.date >= from), prev = mine.filter((r) => r.date <= prevTo);
    markets[m] = { ideas: contentIdeas(cur.filter((r) => r.kind === "QUERY")), slipping: slippingPages(cur.filter((r) => r.kind === "PAGE"), prev.filter((r) => r.kind === "PAGE")) };
  }
  return { from, to: p.today, hasData: rows.length > 0, markets };
}
export type SearchOpportunities = Awaited<ReturnType<typeof searchOpportunities>>;

// First pages of website leads in the last 90 days, counted (no names or contact details), so the weekly run can see which pages win work
export async function leadPages(db: Db, p: { organizationId: string; today: string }) {
  const leads = await db.lead.findMany({ where: { organizationId: p.organizationId, leadSourceId: { not: null }, landingUrl: { not: null }, createdAt: { gte: new Date(`${addDays(p.today, -89)}T00:00:00Z`) } }, select: { landingUrl: true } });
  const c = new Map<string, number>();
  for (const l of leads) { const k = pathOf(l.landingUrl!); c.set(k, (c.get(k) ?? 0) + 1); }
  return [...c].map(([path, leads]) => ({ path, leads })).sort((a, b) => b.leads - a.leads).slice(0, 30);
}

// The organization whose SEARCH_FEED_TOKEN matches, compared in constant time; null when none does or no token is set
export async function orgForFeedToken(db: Db, given: string, env: Record<string, string | undefined> = process.env): Promise<string | null> {
  if (given.length < 32) return null;
  const orgs = await db.organization.findMany({ select: { id: true } });
  const g = crypto.createHash("sha256").update(given).digest();
  let found: string | null = null;
  for (const o of orgs) {
    const t = await getKey(db, o.id, "SEARCH_FEED_TOKEN", env);
    if (t && t.length >= 32 && crypto.timingSafeEqual(g, crypto.createHash("sha256").update(t).digest())) found = o.id;
  }
  return found;
}
