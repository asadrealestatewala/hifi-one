// The Search growth dashboard and its Monday email: website leads (live, from the CRM), Google and Bing search figures and website visits
// (imported daily by search-import.ts), for the whole world, the USA or the UK. Every figure comes from a stored record; a service that is
// not connected shows as "not connected", never as zero. Free of Next.js imports so it can be tested.
import type { PrismaClient } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { isConfigured } from "./integration-keys";
import { googleAuth } from "./search-import";
import { engineFor } from "./search-attribution";

type Db = PrismaClient;
export type Market = "all" | "us" | "uk";
export const MARKETS: { key: Market; label: string }[] = [{ key: "all", label: "All countries" }, { key: "us", label: "USA" }, { key: "uk", label: "UK" }];
export const PERIODS = [7, 28, 90] as const;

const DAY = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (s: string, n: number) => iso(new Date(Date.parse(`${s}T00:00:00Z`) + n * DAY));
export const isMarket = (v: unknown): v is Market => v === "all" || v === "us" || v === "uk";

// Leads and Analytics name countries; Search Console uses ISO alpha-3 codes
const GSC: Record<Exclude<Market, "all">, string> = { us: "usa", uk: "gbr" };
const NAMES: Record<Exclude<Market, "all">, string[]> = { us: ["United States", "USA", "US", "United States of America"], uk: ["United Kingdom", "UK", "Great Britain", "England", "Scotland", "Wales", "Northern Ireland"] };
export function marketOf(country: string | null | undefined): Market | null {
  const c = (country ?? "").trim().toLowerCase();
  if (!c) return null;
  for (const m of ["us", "uk"] as const) if (NAMES[m].some((n) => n.toLowerCase() === c) || c === GSC[m]) return m;
  return null;
}
const inMarket = (m: Market, country: string | null | undefined) => m === "all" || marketOf(country) === m;

// The groups leads and visits are counted in
export type Channel = "search" | "ai" | "social" | "referral" | "direct" | "campaign" | "unknown";
export const CHANNEL_LABEL: Record<Channel, string> = { search: "Search engines", ai: "AI answers", social: "Social media", referral: "Other websites", direct: "Direct", campaign: "Campaigns and ads", unknown: "Not recorded" };
export function leadChannel(source: string | null, medium: string | null): Channel {
  const m = (medium ?? "").toLowerCase();
  if (!source && !medium) return "unknown";
  if (m === "organic") return "search";
  if (m === "ai") return "ai";
  if (m === "social") return "social";
  if (m === "referral") return "referral";
  if (m === "direct" || source === "direct") return "direct";
  const e = engineFor(source);
  if (e?.channel === "ai") return "ai";
  return "campaign";
}
// GA4 source / medium ("google / organic", "chatgpt.com / referral", "(direct) / (none)")
export function visitChannel(source: string, medium: string): Channel {
  const m = medium.toLowerCase();
  const e = engineFor(source.replace(/^\(direct\)$/, ""));
  if (e?.channel === "ai") return "ai";
  if (m === "organic") return "search";
  if (source === "(direct)" || m === "(none)") return "direct";
  if (e?.channel === "social" || /social/.test(m)) return "social";
  if (m === "referral") return "referral";
  return "campaign";
}
export const sourceLabel = (source: string | null) => { if (!source) return "Not recorded"; if (source === "direct" || source === "(direct)") return "Direct"; const e = engineFor(source); return e && e.channel !== "referral" ? e.label : source; };

const change = (now: number, before: number) => ({ now, before, pct: before > 0 ? Math.round(((now - before) / before) * 100) : null });
const pathOf = (u: string | null) => { try { return u ? new URL(u).pathname : null; } catch { return null; } };

export type Sync = { provider: string; label: string; configured: boolean; lastOkAt: Date | null; lastRunAt: Date | null; lastError: string | null };

export async function searchGrowth(db: Db, p: { organizationId: string; today: string; days: number; market: Market }) {
  const org = p.organizationId, m = p.market;
  const from = addDays(p.today, -(p.days - 1)), prevFrom = addDays(from, -p.days), prevTo = addDays(from, -1);
  const since = new Date(`${prevFrom}T00:00:00Z`), cut = new Date(`${from}T00:00:00Z`);

  // Leads: every lead captured by a website form (live)
  const leadRows = await db.lead.findMany({
    where: { organizationId: org, leadSourceId: { not: null }, createdAt: { gte: since } },
    select: { id: true, name: true, createdAt: true, country: true, utmSource: true, utmMedium: true, utmCampaign: true, landingUrl: true, convertedAt: true, clientId: true, stage: { select: { isWon: true } } },
    orderBy: { createdAt: "desc" },
  });
  const all = leadRows.filter((l) => inMarket(m, l.country));
  const cur = all.filter((l) => l.createdAt >= cut), prev = all.filter((l) => l.createdAt < cut);
  const byCountry = { us: cur.filter((l) => marketOf(l.country) === "us").length, uk: cur.filter((l) => marketOf(l.country) === "uk").length, other: cur.filter((l) => l.country && !marketOf(l.country)).length, unknown: cur.filter((l) => !l.country).length };
  const channelCount = (list: typeof cur) => { const c = new Map<Channel, number>(); for (const l of list) { const k = leadChannel(l.utmSource, l.utmMedium); c.set(k, (c.get(k) ?? 0) + 1); } return c; };
  const chNow = channelCount(cur), chPrev = channelCount(prev);
  const leadsByChannel = (Object.keys(CHANNEL_LABEL) as Channel[]).map((k) => ({ key: k, label: CHANNEL_LABEL[k], ...change(chNow.get(k) ?? 0, chPrev.get(k) ?? 0) })).filter((r) => r.now || r.before);
  const srcMap = new Map<string, number>();
  for (const l of cur) { const k = sourceLabel(l.utmSource); srcMap.set(k, (srcMap.get(k) ?? 0) + 1); }
  const leadsBySource = [...srcMap].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n);
  const pageMap = new Map<string, number>();
  for (const l of cur) { const k = pathOf(l.landingUrl); if (k) pageMap.set(k, (pageMap.get(k) ?? 0) + 1); }

  // Won: leads from search engines or AI answers that became Clients, with what has been invoiced to them since they enquired
  const won = cur.filter((l) => (l.convertedAt || l.stage.isWon) && ["search", "ai"].includes(leadChannel(l.utmSource, l.utmMedium)));
  const clientIds = [...new Set(won.map((l) => l.clientId).filter((x): x is string => Boolean(x)))];
  const invoices = clientIds.length ? await db.invoice.findMany({ where: { organizationId: org, clientId: { in: clientIds }, status: { in: ["ISSUED", "PARTIALLY_PAID", "PAID"] } }, select: { clientId: true, currency: true, total: true, issueDate: true } }) : [];
  const firstSeen = new Map<string, Date>();
  for (const l of won) if (l.clientId && (!firstSeen.has(l.clientId) || l.createdAt < firstSeen.get(l.clientId)!)) firstSeen.set(l.clientId, l.createdAt);
  const invoiced = new Map<string, Prisma.Decimal>();
  for (const i of invoices) if (i.issueDate && i.issueDate >= firstSeen.get(i.clientId)!) invoiced.set(i.currency, (invoiced.get(i.currency) ?? new Prisma.Decimal(0)).add(i.total));

  // Search engines (imported daily)
  const sd = await db.searchDaily.findMany({ where: { organizationId: org, date: { gte: prevFrom, lte: p.today } } });
  const sdIn = sd.filter((r) => m === "all" ? true : r.engine === "GOOGLE" && r.country === GSC[m]);
  const sum = (rows: typeof sd) => { const clicks = rows.reduce((a, r) => a + r.clicks, 0), impressions = rows.reduce((a, r) => a + r.impressions, 0); const g = rows.filter((r) => r.engine === "GOOGLE" && r.impressions > 0); const gi = g.reduce((a, r) => a + r.impressions, 0); return { clicks, impressions, position: gi ? Math.round((g.reduce((a, r) => a + r.position * r.impressions, 0) / gi) * 10) / 10 : null }; };
  const sNow = sum(sdIn.filter((r) => r.date >= from)), sPrev = sum(sdIn.filter((r) => r.date <= prevTo));
  const lastSearchDay = sdIn.reduce<string | null>((a, r) => (a && a > r.date ? a : r.date), null);

  const terms = await db.searchTerm.findMany({ where: { organizationId: org, date: { gte: from, lte: p.today }, ...(m === "all" ? {} : { engine: "GOOGLE", country: GSC[m] }) } });
  const topTerms = (kind: "QUERY" | "PAGE") => {
    const g = new Map<string, { term: string; engine: string; clicks: number; impressions: number; posW: number }>();
    for (const t of terms) if (t.kind === kind) {
      const k = `${t.engine}|${t.term}`; const v = g.get(k) ?? { term: t.term, engine: t.engine, clicks: 0, impressions: 0, posW: 0 };
      v.clicks += t.clicks; v.impressions += t.impressions; v.posW += t.position * t.impressions; g.set(k, v);
    }
    return [...g.values()].map((v) => ({ term: kind === "PAGE" ? (pathOf(v.term) ?? v.term) : v.term, engine: v.engine === "GOOGLE" ? "Google" : "Bing", clicks: v.clicks, impressions: v.impressions, position: v.impressions ? Math.round((v.posW / v.impressions) * 10) / 10 : null }))
      .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions).slice(0, 15);
  };
  const queries = topTerms("QUERY");
  const pageClicks = new Map(topTerms("PAGE").map((x) => [x.term, x.clicks]));
  const pages = [...new Set([...pageMap.keys(), ...pageClicks.keys()])].map((path) => ({ path, leads: pageMap.get(path) ?? 0, clicks: pageClicks.get(path) ?? 0 })).sort((a, b) => b.leads - a.leads || b.clicks - a.clicks).slice(0, 12);

  // Website visits (Analytics, imported daily)
  const vd = (await db.visitDaily.findMany({ where: { organizationId: org, date: { gte: prevFrom, lte: p.today } } })).filter((r) => inMarket(m, r.country));
  const vNow = vd.filter((r) => r.date >= from), vPrev = vd.filter((r) => r.date <= prevTo);
  const sessions = (rows: typeof vd) => rows.reduce((a, r) => a + r.sessions, 0);
  const aiMap = new Map<string, number>();
  for (const r of vNow) if (visitChannel(r.source, r.medium) === "ai") { const k = sourceLabel(r.source); aiMap.set(k, (aiMap.get(k) ?? 0) + r.sessions); }
  const visitsByChannel = (Object.keys(CHANNEL_LABEL) as Channel[]).map((k) => ({ key: k, label: CHANNEL_LABEL[k], ...change(sessions(vNow.filter((r) => visitChannel(r.source, r.medium) === k)), sessions(vPrev.filter((r) => visitChannel(r.source, r.medium) === k))) })).filter((r) => r.now || r.before);

  // One series per day for the chart: leads (live), search clicks and visits (imported)
  const series: { date: string; leads: number; clicks: number; visits: number }[] = [];
  for (let d = from; d <= p.today; d = addDays(d, 1)) series.push({ date: d, leads: cur.filter((l) => iso(l.createdAt) === d).length, clicks: sdIn.filter((r) => r.date === d).reduce((a, r) => a + r.clicks, 0), visits: sessions(vNow.filter((r) => r.date === d)) });

  // How fresh each figure is, or why it is missing
  const syncRows = await db.searchSync.findMany({ where: { organizationId: org } });
  const [hasSa, hasGa, hasBing] = await Promise.all([googleAuth(db, org).then(Boolean), isConfigured(db, org, "GA4_PROPERTY_ID"), isConfigured(db, org, "BING_WEBMASTER")]);
  const sync: Sync[] = ([["GOOGLE_SEARCH", "Google Search Console", hasSa], ["GOOGLE_ANALYTICS", "Google Analytics", hasSa && hasGa], ["BING", "Bing Webmaster Tools", hasBing]] as const).map(([provider, label, configured]) => {
    const r = syncRows.find((x) => x.provider === provider);
    return { provider, label, configured, lastOkAt: r?.lastOkAt ?? null, lastRunAt: r?.lastRunAt ?? null, lastError: r?.lastError ?? null };
  });

  return {
    from, to: p.today, days: p.days, market: m,
    leads: { ...change(cur.length, prev.length), byCountry, byChannel: leadsByChannel, bySource: leadsBySource, recent: cur.slice(0, 8).map((l) => ({ id: l.id, name: l.name, at: l.createdAt, country: l.country, source: sourceLabel(l.utmSource), channel: CHANNEL_LABEL[leadChannel(l.utmSource, l.utmMedium)], page: pathOf(l.landingUrl) })) },
    won: { count: won.length, invoiced: [...invoiced].map(([currency, amount]) => ({ currency, amount: amount.toFixed(2) })) },
    search: { clicks: change(sNow.clicks, sPrev.clicks), impressions: change(sNow.impressions, sPrev.impressions), position: { now: sNow.position, before: sPrev.position }, lastDay: lastSearchDay, queries, hasData: sd.length > 0 },
    visits: { sessions: change(sessions(vNow), sessions(vPrev)), byChannel: visitsByChannel, ai: [...aiMap].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n), hasData: vd.length > 0 },
    pages, series, sync,
  };
}
export type SearchGrowth = Awaited<ReturnType<typeof searchGrowth>>;

// ---------- Monday 9:00 email to everyone with search.view ----------
const fmtChange = (c: { now: number; pct: number | null }) => `${c.now.toLocaleString("en-US")}${c.pct === null ? "" : ` (${c.pct >= 0 ? "+" : ""}${c.pct}% on the week before)`}`;

export function weeklyVars(d: SearchGrowth, firstName: string, link: string) {
  const connected = (p: string) => d.sync.find((s) => s.provider === p && s.configured && s.lastOkAt);
  return {
    first_name: firstName, week: `${d.from} to ${d.to}`, leads: fmtChange(d.leads), leads_count: String(d.leads.now),
    leads_us: String(d.leads.byCountry.us), leads_uk: String(d.leads.byCountry.uk),
    leads_sources: d.leads.bySource.slice(0, 5).map((s) => `${s.label} ${s.n}`).join(", ") || "None",
    won: d.won.count ? `${d.won.count}${d.won.invoiced.length ? `, invoiced ${d.won.invoiced.map((i) => `${i.currency} ${Number(i.amount).toLocaleString("en-US")}`).join(" + ")}` : ""}` : "None this week",
    search_clicks: connected("GOOGLE_SEARCH") || connected("BING") ? fmtChange(d.search.clicks) : "Not connected",
    top_terms: d.search.queries.slice(0, 5).map((q) => q.term).join("; ") || (connected("GOOGLE_SEARCH") ? "None yet" : "Not connected"),
    ai_visits: connected("GOOGLE_ANALYTICS") ? (d.visits.ai.map((a) => `${a.label} ${a.n}`).join(", ") || "None") : "Not connected",
    link,
  };
}

export async function sendSearchWeekly(db: Db, p: { organizationId: string; today: string }, deps: { send: (to: string, relatedId: string, vars: Record<string, string>) => Promise<unknown>; notify: (userIds: string[], title: string, body: string, dedupeKey: string) => Promise<unknown>; usersWith: (perm: string) => Promise<string[]>; link: string }) {
  const d = await searchGrowth(db, { organizationId: p.organizationId, today: addDays(p.today, -1), days: 7, market: "all" });
  const people = await db.user.findMany({ where: { id: { in: await deps.usersWith("search.view") }, active: true, userType: "EMPLOYEE" }, select: { id: true, name: true, email: true } });
  let sent = 0;
  for (const u of people) {
    const relatedId = `${u.id}:search-week-${d.from}`;
    if (await db.emailMessage.findFirst({ where: { organizationId: p.organizationId, relatedType: "SearchWeekly", relatedId }, select: { id: true } })) continue;
    if (u.email) await deps.send(u.email, relatedId, weeklyVars(d, (u.name ?? "").trim().split(/\s+/)[0] ?? "", deps.link));
    await deps.notify([u.id], `Website leads last week: ${d.leads.now} (USA ${d.leads.byCountry.us}, UK ${d.leads.byCountry.uk})`, `From search and AI answers: ${(d.leads.byChannel.find((c) => c.key === "search")?.now ?? 0) + (d.leads.byChannel.find((c) => c.key === "ai")?.now ?? 0)}`, `search-weekly:${relatedId}`);
    sent++;
  }
  return { week: `${d.from} to ${d.to}`, sent };
}
