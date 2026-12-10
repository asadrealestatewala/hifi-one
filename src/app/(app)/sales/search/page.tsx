import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { MARKETS, PERIODS, isMarket, searchGrowth, type SearchGrowth } from "@/lib/search-growth";
import { searchOpportunities } from "@/lib/search-opportunities";
import { aiCheckSummary } from "@/lib/ai-checks";
import { Chips, Empty, Notice, PageHeader, Stat } from "@/components/ui";
import ScreenTabs from "@/components/shell/ScreenTabs";

export const dynamic = "force-dynamic";

const n = (v: number) => v.toLocaleString("en-US");
const pct = (c: { pct: number | null }) => (c.pct === null ? "no figures for the period before" : `${c.pct >= 0 ? "+" : ""}${c.pct}% on the period before`);
const when = (d: Date | null) => (d ? d.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "never");

// Search growth: website leads (live from the CRM) and search, visit and AI-answer figures (imported each morning), for all countries,
// the USA or the UK. A service that is not connected says so; its figures are never shown as zero.
export default async function SearchGrowthPage({ searchParams }: { searchParams: Promise<{ days?: string; market?: string }> }) {
  const user = await requirePermission("search.view");
  const sp = await searchParams;
  const days = (PERIODS as readonly number[]).includes(Number(sp.days)) ? Number(sp.days) : 28;
  const market = isMarket(sp.market) ? sp.market : "all";
  const profile = await db.companyProfile.findFirst({ where: { organizationId: user.organizationId, isDefault: true } });
  const today = new Date().toLocaleDateString("en-CA", { timeZone: profile?.timezone ?? "UTC" });
  const [d, opp] = await Promise.all([searchGrowth(db, { organizationId: user.organizationId, today, days, market }), searchOpportunities(db, { organizationId: user.organizationId, today })]);
  const ai = aiCheckSummary();
  const ideaMarkets = (market === "all" ? ["us", "uk"] : [market]) as ("us" | "uk")[];
  const href = (q: { days?: number; market?: string }) => `/sales/search?days=${q.days ?? days}&market=${q.market ?? market}`;
  const google = d.sync.find((s) => s.provider === "GOOGLE_SEARCH")!, ga = d.sync.find((s) => s.provider === "GOOGLE_ANALYTICS")!;
  const searchConnected = d.sync.some((s) => (s.provider === "GOOGLE_SEARCH" || s.provider === "BING") && s.configured && s.lastOkAt);

  return (
    <div className="space-y-5">
      <PageHeader tabs={<ScreenTabs group="crm-reports" current="/sales/search" />} title="Search growth"
        subtitle={`${d.from} to ${d.to}. Leads are live; Google, Bing and Analytics figures arrive each morning and run two to three days behind.`} />
      <div className="flex flex-wrap items-center gap-3">
        <Chips current={market} items={MARKETS.map((m) => ({ key: m.key, label: m.label, href: href({ market: m.key }) }))} />
        <Chips current={String(days)} items={PERIODS.map((p) => ({ key: String(p), label: `${p} days`, href: href({ days: p }) }))} />
      </div>

      <section aria-label="Headline figures" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Website leads" icon="target" value={n(d.leads.now)} hint={pct(d.leads)} />
        <Stat label="Leads from the USA and UK" icon="pin" value={`${d.leads.byCountry.us} · ${d.leads.byCountry.uk}`} hint={`USA · UK. ${d.leads.byCountry.other} other, ${d.leads.byCountry.unknown} country unknown`} />
        <Stat label="Search clicks (Google and Bing)" icon="search" value={searchConnected ? n(d.search.clicks.now) : "Not connected"} hint={searchConnected ? `${pct(d.search.clicks)}${d.search.position.now ? `. Average Google position ${d.search.position.now}` : ""}` : "Add the keys in Settings → Integrations"} />
        <Stat label="Won from search and AI answers" icon="check" value={n(d.won.count)} hint={d.won.invoiced.length ? `Invoiced since they enquired: ${d.won.invoiced.map((i) => `${i.currency} ${Number(i.amount).toLocaleString("en-US")}`).join(" + ")}` : "Leads that became Clients"} />
      </section>

      <section className="card space-y-3" aria-labelledby="trend-title">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="trend-title" className="font-semibold">Leads and search clicks by day</h2>
          <p className="text-xs text-muted"><span className="mr-1 inline-block h-2 w-3 rounded-sm bg-primary align-middle" />Leads <span className="ml-3 mr-1 inline-block h-0.5 w-3 align-middle" style={{ background: "var(--tint-orange)" }} />Search clicks</p>
        </div>
        <TrendChart series={d.series} />
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card space-y-3" aria-labelledby="src-title">
          <h2 id="src-title" className="font-semibold">Where the leads came from</h2>
          {d.leads.now === 0 ? <Empty title="No website leads in this period">New leads from the contact form appear here the moment they arrive, with the engine or site that sent them.</Empty> : (
            <ul className="space-y-2">
              {d.leads.bySource.map((s) => (
                <li key={s.label} className="grid grid-cols-[minmax(0,10rem)_1fr_2.5rem] items-center gap-3 text-sm">
                  <span className="truncate">{s.label}</span>
                  <span className="h-2 rounded-full bg-hover" role="progressbar" aria-valuenow={s.n} aria-valuemax={d.leads.now} aria-label={`${s.label}: ${s.n} leads`}><span className="block h-2 rounded-full bg-primary" style={{ width: `${Math.max(4, (s.n / d.leads.now) * 100)}%` }} /></span>
                  <span className="text-right tabular-nums">{s.n}</span>
                </li>
              ))}
            </ul>
          )}
          {d.leads.byChannel.length > 0 && <p className="text-xs text-muted">{d.leads.byChannel.map((c) => `${c.label} ${c.now}`).join(" · ")}. Leads that arrived before 10 December 2026 show as &ldquo;Not recorded&rdquo;.</p>}
        </section>

        <section className="card space-y-3" aria-labelledby="ai-title">
          <h2 id="ai-title" className="font-semibold">Visits from AI answers</h2>
          {!ga.configured ? <p className="text-sm text-muted">Not connected. Save the Google service account and the Analytics property ID in <Link className="text-primary hover:underline" href="/settings/integrations">Settings → Integrations</Link>.</p>
            : !d.visits.hasData ? <p className="text-sm text-muted">Connected; the first figures arrive after tomorrow morning&apos;s import.</p> : (
              <>
                <p className="text-sm"><b className="text-2xl font-semibold">{n(d.visits.ai.reduce((a, x) => a + x.n, 0))}</b> <span className="text-muted">of {n(d.visits.sessions.now)} website visits came from AI assistants</span></p>
                {d.visits.ai.length === 0 ? <p className="text-sm text-muted">None yet in this period.</p> : <ul className="text-sm">{d.visits.ai.map((a) => <li key={a.label} className="flex justify-between border-b border-border py-1.5 last:border-0"><span>{a.label}</span><span className="tabular-nums">{n(a.n)}</span></li>)}</ul>}
                <p className="text-xs text-muted">All visits: {d.visits.byChannel.map((c) => `${c.label} ${n(c.now)}`).join(" · ")}</p>
              </>
            )}
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card !p-0" aria-labelledby="terms-title">
          <h2 id="terms-title" className="px-5 pt-4 font-semibold">Top search terms</h2>
          {!searchConnected ? <p className="px-5 pb-4 pt-2 text-sm text-muted">Not connected yet.</p> : d.search.queries.length === 0 ? <p className="px-5 pb-4 pt-2 text-sm text-muted">No search terms in this period yet.</p> : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted"><th className="px-5 py-2">Search words</th><th className="py-2 pr-3">Engine</th><th className="py-2 pr-3 text-right">Clicks</th><th className="py-2 pr-3 text-right">Seen</th><th className="py-2 pr-5 text-right">Position</th></tr></thead>
              <tbody>{d.search.queries.map((q) => <tr key={`${q.engine}${q.term}`} className="border-t border-border"><td className="px-5 py-2">{q.term}</td><td className="py-2 pr-3 text-muted">{q.engine}</td><td className="py-2 pr-3 text-right tabular-nums">{n(q.clicks)}</td><td className="py-2 pr-3 text-right tabular-nums">{n(q.impressions)}</td><td className="py-2 pr-5 text-right tabular-nums">{q.position ?? "—"}</td></tr>)}</tbody>
            </table></div>
          )}
        </section>

        <section className="card !p-0" aria-labelledby="pages-title">
          <h2 id="pages-title" className="px-5 pt-4 font-semibold">Pages that bring leads</h2>
          {d.pages.length === 0 ? <p className="px-5 pb-4 pt-2 text-sm text-muted">No pages yet: each new lead records the first page the visitor opened.</p> : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted"><th className="px-5 py-2">First page</th><th className="py-2 pr-3 text-right">Leads</th><th className="py-2 pr-5 text-right">Google clicks</th></tr></thead>
              <tbody>{d.pages.map((p) => <tr key={p.path} className="border-t border-border"><td className="max-w-0 truncate px-5 py-2"><a className="hover:text-primary" href={`https://hifimarketing.co${p.path}`} target="_blank" rel="noopener noreferrer">{p.path}</a></td><td className="py-2 pr-3 text-right tabular-nums">{p.leads}</td><td className="py-2 pr-5 text-right tabular-nums">{searchConnected ? n(p.clicks) : "—"}</td></tr>)}</tbody>
            </table></div>
          )}
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card !p-0" aria-labelledby="ideas-title">
          <div className="px-5 pt-4">
            <h2 id="ideas-title" className="font-semibold">Content ideas from Google</h2>
            <p className="text-xs text-muted">Searches in the last 28 days ({opp.from} to {opp.to}) where the site is seen but not in the top 3. The weekly content run writes or improves pages for these and sends them as a PR.</p>
          </div>
          {!searchConnected ? <p className="px-5 pb-4 pt-2 text-sm text-muted">Not connected yet. Ideas appear after the first Search Console import.</p>
            : ideaMarkets.every((m) => opp.markets[m].ideas.length === 0) ? <p className="px-5 pb-4 pt-2 text-sm text-muted">No searches in the USA or UK have been seen often enough yet (at least 10 times in 28 days).</p> : (
              <div className="overflow-x-auto"><table className="w-full text-sm">
                <thead><tr className="text-left text-xs text-muted"><th className="px-5 py-2">Search words</th>{market === "all" && <th className="py-2 pr-3">Country</th>}<th className="py-2 pr-3 text-right">Seen</th><th className="py-2 pr-3 text-right">Position</th><th className="py-2 pr-5">Next step</th></tr></thead>
                <tbody>{ideaMarkets.flatMap((m) => opp.markets[m].ideas.slice(0, market === "all" ? 6 : 12).map((i) => (
                  <tr key={`${m}${i.term}`} className="border-t border-border"><td className="px-5 py-2">{i.term}</td>{market === "all" && <td className="py-2 pr-3 text-muted">{m === "us" ? "USA" : "UK"}</td>}<td className="py-2 pr-3 text-right tabular-nums">{n(i.impressions)}</td><td className="py-2 pr-3 text-right tabular-nums">{i.position}</td><td className="py-2 pr-5 text-muted">{i.action === "strengthen" ? "Improve the page" : "New page"}</td></tr>
                )))}</tbody>
              </table></div>
            )}
          {searchConnected && ideaMarkets.some((m) => opp.markets[m].slipping.length > 0) && (
            <div className="border-t border-border px-5 py-3 text-sm">
              <p className="mb-1 font-medium">Pages slipping in Google</p>
              <ul className="space-y-1">{ideaMarkets.flatMap((m) => opp.markets[m].slipping.slice(0, 5).map((s) => <li key={`${m}${s.path}`} className="flex justify-between gap-3"><span className="truncate">{s.path}{market === "all" ? ` (${m === "us" ? "USA" : "UK"})` : ""}</span><span className="whitespace-nowrap tabular-nums text-muted">{s.positionBefore} → {s.positionNow}</span></li>))}</ul>
            </div>
          )}
        </section>

        <section className="card space-y-3" aria-labelledby="aicheck-title">
          <h2 id="aicheck-title" className="font-semibold">Named in AI answers</h2>
          {!ai ? <p className="text-sm text-muted">The first monthly check runs with the next weekly content run: 20 buyer questions (10 for the USA, 10 for the UK), recording whether HIFI is named and whether a hifimarketing.co page is a source.</p> : (
            <>
              <ul className="space-y-2 text-sm">{ai.markets.filter((m) => ideaMarkets.includes(m.market)).map((m) => (
                <li key={m.market}>
                  <div className="flex items-baseline justify-between gap-2"><span>{m.market === "us" ? "USA" : "UK"} questions</span><span className="tabular-nums"><b>{m.named}</b> of {m.asked} name HIFI{m.namedBefore !== null ? ` (was ${m.namedBefore})` : ""}</span></div>
                  <span className="mt-1 block h-2 rounded-full bg-hover" role="progressbar" aria-valuenow={m.named} aria-valuemax={m.asked} aria-label={`${m.market === "us" ? "USA" : "UK"}: named in ${m.named} of ${m.asked} answers`}><span className="block h-2 rounded-full bg-primary" style={{ width: `${m.asked ? (m.named / m.asked) * 100 : 0}%` }} /></span>
                  <span className="text-xs text-muted">A hifimarketing.co page was a source in {m.cited}.</span>
                </li>
              ))}</ul>
              <p className="text-xs text-muted">Checked on {ai.checkedOn} using {ai.method}. ChatGPT, Perplexity and Gemini are not asked directly, so treat this as a guide to how visible the site is in AI answers.</p>
            </>
          )}
        </section>
      </div>

      <section className="card space-y-2" aria-labelledby="recent-title">
        <h2 id="recent-title" className="font-semibold">Latest website leads</h2>
        {d.leads.recent.length === 0 ? <p className="text-sm text-muted">None in this period.</p> : (
          <ul className="divide-y divide-border text-sm">{d.leads.recent.map((l) => (
            <li key={l.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
              <Link className="font-medium hover:text-primary" href={`/leads/${l.id}`}>{l.name}</Link>
              <span className="text-muted">{[l.source, l.country, l.page].filter(Boolean).join(" · ")} · {l.at.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
            </li>
          ))}</ul>
        )}
      </section>

      <section className="card space-y-2" aria-labelledby="sync-title">
        <h2 id="sync-title" className="font-semibold">Connected services</h2>
        <ul className="space-y-1.5 text-sm">{d.sync.map((s) => (
          <li key={s.provider} className="flex flex-wrap justify-between gap-2">
            <span>{s.label}</span>
            <span className="text-muted">{!s.configured ? "Not connected" : s.lastOkAt ? `Last brought in ${when(s.lastOkAt)}` : s.lastRunAt ? "Connected, the last try failed" : "Connected, first import tomorrow at 7:00"}</span>
          </li>
        ))}</ul>
        {d.sync.filter((s) => s.configured && s.lastError).map((s) => <Notice key={s.provider} kind="error">{s.label}: {s.lastError}</Notice>)}
        {!google.configured && user.permissions.has("integrations.manage") && <p className="text-xs text-muted">Add the keys in <Link className="text-primary hover:underline" href="/settings/integrations">Settings → Integrations</Link>.</p>}
      </section>
    </div>
  );
}

// Bars for leads, a line for search clicks, each on its own scale; dates under the first and last bar
function TrendChart({ series }: { series: SearchGrowth["series"] }) {
  const W = 720, H = 180, pad = 24, bw = (W - pad * 2) / series.length;
  const maxL = Math.max(1, ...series.map((s) => s.leads)), maxC = Math.max(1, ...series.map((s) => s.clicks));
  const y = (v: number, max: number) => H - pad - (v / max) * (H - pad * 2);
  const line = series.map((s, i) => `${i ? "L" : "M"}${(pad + bw * i + bw / 2).toFixed(1)},${y(s.clicks, maxC).toFixed(1)}`).join(" ");
  const hasClicks = series.some((s) => s.clicks > 0);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-44 w-full" role="img" aria-label={`Leads per day, highest ${maxL}${hasClicks ? `; search clicks per day, highest ${maxC}` : ""}`}>
      <line x1={pad} x2={W - pad} y1={H - pad} y2={H - pad} stroke="var(--border)" />
      {series.map((s, i) => s.leads > 0 && <rect key={s.date} x={pad + bw * i + bw * 0.2} width={bw * 0.6} y={y(s.leads, maxL)} height={H - pad - y(s.leads, maxL)} rx={2} fill="var(--primary)"><title>{`${s.date}: ${s.leads} lead${s.leads === 1 ? "" : "s"}, ${s.clicks} search clicks`}</title></rect>)}
      {hasClicks && <path d={line} fill="none" stroke="var(--tint-orange)" strokeWidth={2} />}
      <text x={pad} y={H - 6} fontSize={11} fill="currentColor" className="text-muted">{series[0]?.date}</text>
      <text x={W - pad} y={H - 6} fontSize={11} textAnchor="end" fill="currentColor" className="text-muted">{series[series.length - 1]?.date}</text>
      <text x={pad} y={14} fontSize={11} fill="currentColor" className="text-muted">{maxL} lead{maxL === 1 ? "" : "s"}</text>
    </svg>
  );
}
