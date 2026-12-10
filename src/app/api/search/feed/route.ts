import { db } from "@/lib/db";
import { limiter } from "@/lib/rate-limit";
import { aiCheckSummary } from "@/lib/ai-checks";
import { leadPages, orgForFeedToken, searchOpportunities } from "@/lib/search-opportunities";
import { searchGrowth } from "@/lib/search-growth";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", "x-robots-tag": "noindex" } });

// Read-only feed for the weekly content run: GET with "Authorization: Bearer <SEARCH_FEED_TOKEN>". Without that key saved in Settings →
// Integrations the feed is off (404). Wrong tokens are rate limited. It returns search terms, content ideas, slipping pages and counts of
// leads by first page: no names, emails, phone numbers, money or anything about Clients.
export async function GET(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  if (!limiter("search-feed", 30, 3_600_000).take(ip)) return reply({ error: "Too many requests" }, 429);
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const organizationId = await orgForFeedToken(db, given);
  if (!organizationId) return reply({ error: "Not found" }, 404);
  const profile = await db.companyProfile.findFirst({ where: { organizationId, isDefault: true }, select: { timezone: true } });
  const today = new Date().toLocaleDateString("en-CA", { timeZone: profile?.timezone ?? "UTC" });
  const [opportunities, pages, growth] = await Promise.all([searchOpportunities(db, { organizationId, today }), leadPages(db, { organizationId, today }), searchGrowth(db, { organizationId, today, days: 28, market: "all" })]);
  return reply({
    generatedAt: new Date().toISOString(),
    today,
    sync: growth.sync.map((s) => ({ service: s.label, connected: s.configured, lastOkAt: s.lastOkAt, lastError: s.lastError })),
    topQueries: growth.search.queries,
    opportunities,
    leadPages: pages,
    aiCheck: aiCheckSummary(),
  });
}
