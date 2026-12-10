// Lead insights: 3 to 5 short points per prospect, written by Claude from what we already know about the business (Google details and
// reviews, the website check, Facebook numbers, the opportunity score) and the Solutions and services we sell. Read-only advice for the
// sales team: nothing is sent to the business. Free of Next.js imports so it can be tested against the database.
import type { PrismaClient } from "@prisma/client";
import { askClaude, ContentAiError, type FetchLike } from "./content-ai";
import { getKey } from "./integration-keys";
import { SERVICES } from "./prospect-score";
import { isManager, prospectScope, canSearch, type Actor } from "./prospector";
import type { PlaceReview } from "./places";

type Db = PrismaClient;
export class InsightsError extends Error {}
export const BATCH = 10; // businesses per Claude request
export const MAX_PER_RUN = 60; // one search's worth
export const FRESH_DAYS = 30; // insights are not rewritten within a month unless asked

const SCHEMA = {
  type: "object", additionalProperties: false, required: ["businesses"],
  properties: { businesses: { type: "array", items: { type: "object", additionalProperties: false, required: ["ref", "points"], properties: { ref: { type: "integer" }, points: { type: "array", items: { type: "string" } } } } } },
} as const;

type Row = Awaited<ReturnType<typeof loadRows>>[number];
async function loadRows(db: Db, organizationId: string, ids: string[]) {
  return db.prospect.findMany({
    where: { organizationId, id: { in: ids } },
    select: { id: true, name: true, primaryType: true, address: true, city: true, country: true, website: true, phone: true, email: true, rating: true, ratingCount: true, reviews: true, notes: true, scoreService: true, score: true, insightsAt: true,
      websiteCheck: { select: { status: true, reachable: true, https: true, hasAnalytics: true, hasMetaPixel: true, hasContactForm: true, hasWhatsapp: true, mobileScore: true, seoScore: true } },
      social: { select: { status: true, followers: true, lastPostAt: true } } },
  });
}

const yes = (v: boolean | null | undefined, t: string | null, f: string) => (v == null ? null : v ? t : f);
export function describe(r: Row, i: number): string {
  const c = r.websiteCheck, s = r.social;
  const reviews = (Array.isArray(r.reviews) ? (r.reviews as PlaceReview[]) : []).slice(0, 5);
  const facts = [
    `Business ${i}: ${r.name}`,
    r.primaryType ? `Type: ${r.primaryType.replace(/_/g, " ")}` : null,
    [r.address, r.city, r.country].filter(Boolean).length ? `Location: ${[r.address ?? r.city, r.country].filter(Boolean).join(", ")}` : null,
    `Website: ${r.website ?? "none listed on Google"}`,
    r.rating != null ? `Google rating: ${r.rating} from ${r.ratingCount ?? 0} reviews` : "Google rating: none",
    c?.status === "DONE" ? `Website check: ${[c.reachable === false ? "site is down" : null, yes(c.https, null, "no HTTPS"), yes(c.hasAnalytics, "has analytics", "no analytics"), yes(c.hasMetaPixel, "has Meta Pixel", "no Meta Pixel"), yes(c.hasContactForm, "has contact form", "no contact form"), yes(c.hasWhatsapp, "has WhatsApp button", "no WhatsApp button"), c.mobileScore != null ? `mobile speed ${c.mobileScore}/100` : null, c.seoScore != null ? `SEO ${c.seoScore}/100` : null].filter(Boolean).join(", ")}` : null,
    s?.status === "OK" ? `Facebook: ${s.followers ?? "unknown"} followers${s.lastPostAt ? `, last post ${s.lastPostAt.toISOString().slice(0, 10)}` : ""}` : s?.status === "NOT_FOUND" ? "Facebook: no page found" : null,
    r.scoreService ? `Our scoring suggests leading with: ${SERVICES[r.scoreService as keyof typeof SERVICES]?.label ?? r.scoreService}` : null,
    r.notes ? `Sales notes: ${r.notes.slice(0, 300)}` : null,
    ...(reviews.length ? ["Recent Google reviews:", ...reviews.map((v) => `- ${v.rating ?? "?"} stars: ${v.text.slice(0, 350)}`)] : []),
  ];
  return facts.filter(Boolean).join("\n");
}

export function insightsPrompt(rows: Row[], offer: { solutions: string[] }) {
  return [
    "You help the sales team of Hifi Marketing and Technologies, a digital agency, prepare for a first call with local businesses.",
    "What we sell:",
    `- Services: ${Object.values(SERVICES).map((s) => s.label).join("; ")}.`,
    ...(offer.solutions.length ? [`- Software Solutions: ${offer.solutions.join("; ")}.`] : []),
    "",
    "For each business below, write 3 to 5 short points (one sentence each, at most 25 words) a salesperson can read in 20 seconds:",
    "1. What the business does and who its customers seem to be.",
    "2. What customers praise or complain about in the reviews (skip if there are no reviews).",
    "3. The clearest gap in its online presence, from the facts given.",
    "4. Which of our services or Solutions to pitch first, and why, in one line.",
    "5. Optionally, a one-line opening sentence for the call.",
    "Use only the facts given. Never invent numbers, owners' names, prices or awards. Plain English, no markdown, no emojis.",
    "Return one entry per business, with ref set to the business number.",
    "",
    ...rows.map((r, i) => describe(r, i)).join("\n\n").split("\n"),
  ].join("\n");
}

export function cleanPoints(points: unknown): string[] {
  if (!Array.isArray(points)) return [];
  return points.map((p) => String(p ?? "").replace(/[*#`_]/g, "").replace(/\s+/g, " ").replace(/^[-•\d.)\s]+/, "").trim().slice(0, 240)).filter((p) => p.length > 3).slice(0, 5);
}

export type InsightsResult = { written: number; skipped: number; failed: number; costUsd: number; error: string | null };

// Writes insights for the given prospects (the caller has already checked who may see them). Fresh ones are skipped unless forced.
export async function writeInsights(db: Db, p: { organizationId: string; ids: string[]; force?: boolean; apiKey?: string; fetchImpl?: FetchLike; now?: Date; concurrency?: number }): Promise<InsightsResult> {
  const key = p.apiKey ?? (await getKey(db, p.organizationId, "ANTHROPIC"));
  if (!key) throw new InsightsError("AI insights are not configured: a Super Admin adds the Anthropic API key in Settings → Integrations.");
  const now = p.now ?? new Date();
  const fresh = new Date(now.getTime() - FRESH_DAYS * 86_400_000);
  const all = await loadRows(db, p.organizationId, [...new Set(p.ids)].slice(0, MAX_PER_RUN));
  const todo = all.filter((r) => p.force || !r.insightsAt || r.insightsAt < fresh);
  const solutions = (await db.saasProduct.findMany({ where: { organizationId: p.organizationId, active: true }, orderBy: { sortOrder: "asc" }, select: { name: true, businessLabel: true, tagline: true } }))
    .map((s) => `${s.name} (for ${s.businessLabel}${s.tagline ? `: ${s.tagline}` : ""})`);
  const batches: Row[][] = [];
  for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH));
  const res: InsightsResult = { written: 0, skipped: all.length - todo.length, failed: 0, costUsd: 0, error: null };
  const one = async (rows: Row[]) => {
    try {
      const { data, cost } = await askClaude<{ businesses: { ref: number; points: string[] }[] }>({ key, prompt: insightsPrompt(rows, { solutions }), schema: SCHEMA, maxTokens: 6000, effort: "low", fetchImpl: p.fetchImpl, timeoutMs: 120_000 });
      res.costUsd += cost;
      const got = new Map(data.businesses.map((b) => [b.ref, cleanPoints(b.points)]));
      for (const [i, r] of rows.entries()) {
        const points = got.get(i) ?? [];
        if (points.length < 2) { res.failed++; continue; }
        await db.prospect.update({ where: { id: r.id }, data: { insights: points, insightsAt: now } });
        res.written++;
      }
    } catch (e) {
      if (!(e instanceof ContentAiError)) throw e;
      res.failed += rows.length; res.error = e.message;
    }
  };
  const lanes = Math.max(1, p.concurrency ?? 3);
  for (let i = 0; i < batches.length; i += lanes) await Promise.all(batches.slice(i, i + lanes).map(one));
  res.costUsd = Number(res.costUsd.toFixed(4));
  return res;
}

// For the "Write AI insights" button: only prospects the person can see, and only people who may search or manage
export async function writeInsightsFor(db: Db, actor: Actor, ids: string[], opts: { force?: boolean; apiKey?: string; fetchImpl?: FetchLike; now?: Date } = {}) {
  if (!(isManager(actor) || canSearch(actor))) throw new InsightsError("You do not have access to write AI insights.");
  const visible = await db.prospect.findMany({ where: { AND: [prospectScope(actor), { id: { in: ids } }] }, select: { id: true } });
  return writeInsights(db, { organizationId: actor.organizationId, ids: visible.map((v) => v.id), ...opts });
}
