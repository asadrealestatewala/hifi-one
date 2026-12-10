// AI help for the content calendar: a client's content profile, a whole month of draft posts written by Claude,
// and one image per post made by Google's image model. Free of Next.js imports so it can be tested.
//
// Rules this file keeps:
// - AI only ever creates DRAFT posts (and attaches a draft image). Nothing reaches a client until a person moves it on.
// - Dates, post types and platforms come from the client's quota and profile, decided here in code. Claude writes the words.
// - Estimated cost of every AI action is stored, and a client's monthly cap stops further spending.
import type { PrismaClient } from "@prisma/client";
import { brandPromptLine, getKit } from "./brand-kit";
import { ContentError, createContent, editContent } from "./content";
import { CAPTION_LIMITS, PLATFORM_META, PLATFORMS, cleanPlatformCopy, isEditable } from "./content-rules";
import { getKey } from "./integration-keys";
import { notify } from "./notifications";
import type { FileActor } from "./file-access";
import { saveFile } from "./files";
import type { StorageProvider } from "./storage";

type Db = PrismaClient;
export class ContentAiError extends Error {}

export const PLAN_MODEL = process.env.CONTENT_AI_MODEL ?? "claude-opus-5-5";
export const IMAGE_MODEL = process.env.CONTENT_IMAGE_MODEL ?? "gemini-2.5-flash-image";
// Estimated prices in US dollars, used only for the cap and the "spent this month" figure. They are estimates, not invoices.
export const EST_IMAGE_USD = 0.05;
const EST_INPUT_PER_MTOK = 4, EST_OUTPUT_PER_MTOK = 20; // Claude Opus 5.5 list prices
export const estimateTextCost = (u: { inputTokens: number; outputTokens: number }) => Number(((u.inputTokens * EST_INPUT_PER_MTOK + u.outputTokens * EST_OUTPUT_PER_MTOK) / 1_000_000).toFixed(4));

// The three kinds of work a retainer promises, and the post type each plans as
export const PLAN_TYPES = [
  { key: "REEL", postType: "REEL", label: "Reels", time: "18:00" },
  { key: "LONG_VIDEO", postType: "VIDEO", label: "Long videos", time: "20:00" },
  { key: "STATIC_CREATIVE", postType: "STATIC", label: "Static creatives", time: "12:00" },
] as const;
export type PlanCounts = { REEL: number; LONG_VIDEO: number; STATIC_CREATIVE: number };

const PLATFORMS_FOR: Record<string, string[]> = {
  REEL: ["INSTAGRAM", "FACEBOOK", "TIKTOK", "YOUTUBE", "SNAPCHAT"],
  VIDEO: ["YOUTUBE", "FACEBOOK", "LINKEDIN"],
  STATIC: ["INSTAGRAM", "FACEBOOK", "LINKEDIN", "X", "PINTEREST"],
};
// Where a post of this type can go, from the client's platforms; a client with none set gets Instagram and Facebook
export function platformsFor(postType: string, clientPlatforms: string[]): string[] {
  const own = clientPlatforms.filter((p) => (PLATFORMS as readonly string[]).includes(p));
  const fit = own.filter((p) => (PLATFORMS_FOR[postType] ?? []).includes(p));
  if (fit.length) return fit;
  if (own.length) return own.slice(0, 2);
  return ["INSTAGRAM", "FACEBOOK"];
}

export const isMonth = (v: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

// Days a post can go out: every day except Sunday, and nothing before `from` (a YYYY-MM-DD, normally today) in the current month
export function postingDays(month: string, from?: string): string[] {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const out: string[] = [];
  for (let d = 1; d <= last; d++) {
    const date = `${month}-${String(d).padStart(2, "0")}`;
    if (new Date(date + "T00:00:00Z").getUTCDay() === 0) continue;
    if (from && date < from) continue;
    out.push(date);
  }
  return out;
}

export type Slot = { date: string; time: string; postType: string; platforms: string[] };

// One slot per post to make: types are mixed so the same kind never bunches up, and posts are spread over the month's days.
export function buildSlots(p: { month: string; counts: PlanCounts; platforms: string[]; from?: string }): Slot[] {
  const days = postingDays(p.month, p.from);
  const total = p.counts.REEL + p.counts.LONG_VIDEO + p.counts.STATIC_CREATIVE;
  if (total === 0) return [];
  if (days.length === 0) throw new ContentAiError("There are no days left in that month to plan posts on.");
  const left = PLAN_TYPES.map((t) => ({ ...t, left: p.counts[t.key] }));
  const order: typeof PLAN_TYPES[number][] = [];
  for (let i = 0; i < total; i++) {
    // the type with the most still to place, measured against its share, goes next
    left.sort((a, b) => b.left / (p.counts[b.key] || 1) - a.left / (p.counts[a.key] || 1) || b.left - a.left);
    const t = left.find((x) => x.left > 0)!;
    t.left--;
    order.push(t);
  }
  return order.map((t, i) => ({ date: days[Math.min(days.length - 1, Math.floor((i * days.length) / total))], time: t.time, postType: t.postType, platforms: platformsFor(t.postType, p.platforms) }));
}

// ---------------------------------------------------------------------------------------------------------------------------
// Client content profile
// ---------------------------------------------------------------------------------------------------------------------------
export type ProfileInput = { brandVoice?: string; audience?: string; about?: string; topics?: string; avoid?: string; languages?: string; hashtagRules?: string; visualStyle?: string; platforms?: string[]; monthlyCapUsd?: string | number };
const clip = (v: string | undefined, max: number, label: string) => { const t = (v ?? "").trim(); if (t.length > max) throw new ContentAiError(`${label} is too long (${max} characters at most).`); return t || null; };

export async function saveProfile(db: Db, p: { organizationId: string; clientId: string; actorId: string; input: ProfileInput }) {
  if (!(await db.client.findFirst({ where: { id: p.clientId, organizationId: p.organizationId } }))) throw new ContentAiError("Client not found.");
  const i = p.input;
  const platforms = [...new Set(i.platforms ?? [])];
  if (platforms.some((x) => !(PLATFORMS as readonly string[]).includes(x))) throw new ContentAiError("Choose platforms from the list.");
  const cap = i.monthlyCapUsd === undefined || i.monthlyCapUsd === "" ? 10 : Number(i.monthlyCapUsd);
  if (!Number.isFinite(cap) || cap < 0 || cap > 1000) throw new ContentAiError("Enter a monthly AI limit between 0 and 1000 dollars.");
  const data = {
    brandVoice: clip(i.brandVoice, 1000, "Brand voice"), audience: clip(i.audience, 1000, "Audience"), about: clip(i.about, 4000, "About the business"), topics: clip(i.topics, 2000, "Topics"),
    avoid: clip(i.avoid, 1500, "Things to avoid"), languages: clip(i.languages, 200, "Languages"), hashtagRules: clip(i.hashtagRules, 500, "Hashtag rules"), visualStyle: clip(i.visualStyle, 1000, "Visual style"),
    platforms, monthlyCapUsd: cap.toFixed(2), updatedById: p.actorId,
  };
  return db.clientContentProfile.upsert({ where: { clientId: p.clientId }, update: data, create: { ...data, organizationId: p.organizationId, clientId: p.clientId } });
}

// ---------------------------------------------------------------------------------------------------------------------------
// What a month still needs, and what AI has already cost
// ---------------------------------------------------------------------------------------------------------------------------
const QUOTA_OF_TYPE: Record<string, keyof PlanCounts> = { REEL: "REEL", VIDEO: "LONG_VIDEO", LIVE: "LONG_VIDEO", STATIC: "STATIC_CREATIVE", CAROUSEL: "STATIC_CREATIVE", STORY: "STATIC_CREATIVE" };

// Quota promised by the client's active retainers, posts already planned for that month, and what is left to plan
export async function monthNeeds(db: Db, p: { organizationId: string; clientId: string; month: string }) {
  const quotas = await db.engagementQuota.findMany({ where: { period: "MONTH", key: { in: PLAN_TYPES.map((t) => t.key) }, engagement: { organizationId: p.organizationId, clientId: p.clientId, status: "ACTIVE" } }, select: { key: true, quantity: true } });
  const promised: PlanCounts = { REEL: 0, LONG_VIDEO: 0, STATIC_CREATIVE: 0 };
  for (const q of quotas) promised[q.key as keyof PlanCounts] += q.quantity;
  const posts = await db.contentItem.findMany({ where: { organizationId: p.organizationId, clientId: p.clientId, plannedDate: { startsWith: p.month } }, select: { postType: true } });
  const planned: PlanCounts = { REEL: 0, LONG_VIDEO: 0, STATIC_CREATIVE: 0 };
  for (const x of posts) { const k = QUOTA_OF_TYPE[x.postType]; if (k) planned[k]++; }
  const remaining: PlanCounts = { REEL: Math.max(0, promised.REEL - planned.REEL), LONG_VIDEO: Math.max(0, promised.LONG_VIDEO - planned.LONG_VIDEO), STATIC_CREATIVE: Math.max(0, promised.STATIC_CREATIVE - planned.STATIC_CREATIVE) };
  return { promised, planned, remaining, hasQuota: quotas.length > 0 };
}

export async function aiSpend(db: Db, clientId: string, month: string) {
  const r = await db.contentAiRun.aggregate({ where: { clientId, month }, _sum: { estimatedCostUsd: true } });
  return Number(r._sum.estimatedCostUsd ?? 0);
}
export async function assertUnderCap(db: Db, clientId: string, month: string, capUsd: number, adding: number) {
  const spent = await aiSpend(db, clientId, month);
  if (spent + adding > capUsd) throw new ContentAiError(`This client's AI limit for ${month} is $${capUsd.toFixed(2)} and about $${spent.toFixed(2)} is used. Raise the limit in the client's content profile to continue.`);
}

// ---------------------------------------------------------------------------------------------------------------------------
// Monthly plan written by Claude
// ---------------------------------------------------------------------------------------------------------------------------
export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

const PLAN_SCHEMA = {
  type: "object", additionalProperties: false, required: ["posts"],
  properties: {
    posts: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["slot", "title", "caption", "hashtags", "brief"],
        properties: { slot: { type: "integer" }, title: { type: "string" }, caption: { type: "string" }, hashtags: { type: "string" }, brief: { type: "string" } },
      },
    },
  },
} as const;

// With "also design the static posts", each post also carries the words for its image. Only text layouts are offered,
// because a month's plan has no photos yet: the team adds a photo later and redraws.
export const PLAN_DESIGN_LAYOUTS = ["QUOTE", "TIP", "BOLD"] as const;
const ON_IMAGE = {
  type: "object", additionalProperties: false, required: ["headline", "sub", "cta", "label", "layout"],
  properties: { headline: { type: "string" }, sub: { type: "string" }, cta: { type: "string" }, label: { type: "string" }, layout: { type: "string", enum: [...PLAN_DESIGN_LAYOUTS] } },
} as const;
const planSchema = (designs: boolean) => designs ? {
  ...PLAN_SCHEMA,
  properties: { posts: { type: "array", items: { ...PLAN_SCHEMA.properties.posts.items, required: [...PLAN_SCHEMA.properties.posts.items.required, "onImage"], properties: { ...PLAN_SCHEMA.properties.posts.items.properties, onImage: ON_IMAGE } } } },
} : PLAN_SCHEMA;
export type OnImage = { headline: string; sub: string; cta: string; label: string; layout: string };

// One structured-output call to Claude. Returns the parsed JSON and an estimated cost; every error becomes a plain sentence.
export async function askClaude<T>(p: { key: string; prompt: string; schema: object; maxTokens: number; fetchImpl?: FetchLike; timeoutMs?: number; effort?: "low" | "medium" | "high" }): Promise<{ data: T; cost: number }> {
  const doFetch: FetchLike = p.fetchImpl ?? (fetch as unknown as FetchLike);
  let res: Awaited<ReturnType<FetchLike>>;
  try {
    res = await doFetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": p.key, "anthropic-version": "2023-06-01", "anthropic-beta": "server-side-fallback-2026-07-01" },
      body: JSON.stringify({
        model: PLAN_MODEL, max_tokens: p.maxTokens, fallbacks: "default",
        output_config: { effort: p.effort ?? "medium", format: { type: "json_schema", schema: p.schema } },
        messages: [{ role: "user", content: p.prompt }],
      }),
      signal: AbortSignal.timeout(p.timeoutMs ?? 240_000),
    });
  } catch { throw new ContentAiError("Claude could not be reached. Try again in a minute."); }
  const body = (await res.json().catch(() => null)) as { stop_reason?: string; content?: { type: string; text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } } | null;
  if (!res.ok) throw new ContentAiError(res.status === 401 ? "The Anthropic API key was refused. Check it in Settings → Integrations." : `Claude returned an error (${res.status}). Try again later.`);
  const cost = estimateTextCost({ inputTokens: body?.usage?.input_tokens ?? 4000, outputTokens: body?.usage?.output_tokens ?? 4000 });
  if (body?.stop_reason === "refusal") throw new ContentAiError("Claude declined this request. Check the client profile and brief, or write it by hand.");
  if (body?.stop_reason === "max_tokens") throw new ContentAiError("Claude's answer was cut off. Try again with less at a time.");
  try { return { data: JSON.parse(body?.content?.find((c) => c.type === "text")?.text ?? "") as T, cost }; }
  catch { throw new ContentAiError("Claude's answer could not be read. Try again."); }
}

type ProfileRow = Awaited<ReturnType<Db["clientContentProfile"]["findFirstOrThrow"]>>;

export function planPrompt(p: { clientName: string; clientType: string; month: string; monthLabel: string; profile: Pick<ProfileRow, "brandVoice" | "audience" | "about" | "topics" | "avoid" | "languages" | "hashtagRules">; monthBrief: string; slots: Slot[]; recentTitles?: string[]; hashtagGroups?: { name: string; tags: string }[]; designs?: boolean }) {
  const f = p.profile;
  const line = (k: string, v: string | null) => (v ? `${k}: ${v}` : null);
  return [
    `You plan a month of social media posts for a marketing agency's client. Write every post the agency will make for ${p.clientName} in ${p.monthLabel}.`,
    "",
    "About the client:",
    ...[line("Business", f.about), line("Audience", f.audience), line("Brand voice", f.brandVoice), line("Topics to cover", f.topics), line("Never say or show", f.avoid), line("Languages", f.languages), line("Hashtag rules", f.hashtagRules)].filter(Boolean) as string[],
    "",
    `This month's brief from the project manager (offers, events, dates to use):`,
    p.monthBrief.trim() || "None given. Use the topics above and normal seasonal moments.",
    ...(p.hashtagGroups?.length ? ["", "Saved hashtag sets for this client (use the brand set on every post, others where they fit):", ...p.hashtagGroups.map((g) => `- ${g.name}: ${g.tags}`)] : []),
    ...(p.recentTitles?.length ? ["", "Posts already made for this client recently. Do not repeat these ideas or angles:", ...p.recentTitles.map((t) => `- ${t}`)] : []),
    "",
    `The posts to write, one per slot. The date, type and platforms are already decided; write the content for each:`,
    ...p.slots.map((s, i) => `Slot ${i}: ${s.date}, ${s.postType === "REEL" ? "short video (Reel)" : s.postType === "VIDEO" ? "long video" : "static image post"}, for ${s.platforms.join(" and ")}`),
    "",
    "For every slot return:",
    "- title: a short working title the team will recognise (under 80 characters), not the caption.",
    "- caption: the finished caption, ready to post, in the client's voice and language, written for the platforms listed. No hashtags inside it.",
    "- hashtags: 5 to 10 relevant hashtags separated by spaces (follow the hashtag rules), or an empty string for LinkedIn only.",
    "- brief: instructions for the designer or editor: for a static post the layout, headline text on the image and visual idea; for a video the opening hook, the shot list in order and the closing line, with a length.",
    ...(p.designs ? [
      "- onImage: the words drawn on the branded image of a static image post: headline of 8 words or fewer (at most 60 characters), sub one short line (at most 120 characters) or empty, cta button text of 1 to 3 words or empty, label a small tag such as \"New\" (at most 24 characters) or empty, and layout QUOTE (a saying or testimonial), TIP (a tip or how-to) or BOLD (an announcement or offer). English or Roman Urdu only, in Latin letters. For a video slot return empty strings and layout BOLD.",
    ] : []),
    "Use a mix of themes across the month so the posts do not repeat each other. Tie posts to the brief's dates and offers where it makes sense. Never invent prices, discounts, awards, phone numbers or claims that the client details do not give you. Return exactly one post for each slot, with slot set to its number.",
  ].join("\n");
}

// What the planner should know from earlier work: recent post titles (so ideas do not repeat) and the client's hashtag sets
export async function planMemory(db: Db, organizationId: string, clientId: string, month: string) {
  const [y, m] = month.split("-").map(Number);
  const from = new Date(Date.UTC(y, m - 4, 1)).toISOString().slice(0, 10);
  const [recent, groups] = await Promise.all([
    db.contentItem.findMany({ where: { organizationId, clientId, plannedDate: { gte: from, lt: `${month}-01` } }, orderBy: { plannedDate: "desc" }, take: 80, select: { title: true } }),
    db.hashtagGroup.findMany({ where: { organizationId, clientId }, orderBy: { name: "asc" }, take: 10, select: { name: true, tags: true } }),
  ]);
  return { recentTitles: [...new Set(recent.map((r) => r.title))], hashtagGroups: groups };
}

export type PlanResult = { runId: string; created: number; estimatedCostUsd: number };

// The planner's on-image words, trimmed to the design limits. Unusable words (empty, or Urdu or Arabic script) give no design.
export function planDesignWords(o: OnImage): { headline: string; sub: string | null; cta: string | null; label: string | null; layout: string } | null {
  const cut = (v: string, max: number) => { const t = (v ?? "").replace(/\s+/g, " ").trim(); return t.length > max ? t.slice(0, max).replace(/\s+\S*$/, "") : t; };
  const rtl = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
  const w = { headline: cut(o.headline, 60), sub: cut(o.sub, 120) || null, cta: cut(o.cta, 24) || null, label: cut(o.label, 24) || null };
  if (!w.headline || [w.headline, w.sub, w.cta, w.label].some((x) => x && rtl.test(x))) return null;
  return { ...w, layout: (PLAN_DESIGN_LAYOUTS as readonly string[]).includes(o.layout) ? o.layout : "BOLD" };
}

export async function generatePlan(db: Db, p: {
  organizationId: string; clientId: string; month: string; counts: PlanCounts; monthBrief?: string; actorId: string; today?: string; fetchImpl?: FetchLike; apiKey?: string; designs?: boolean;
}): Promise<PlanResult> {
  if (!isMonth(p.month)) throw new ContentAiError("Choose a month.");
  const today = p.today ?? new Date().toISOString().slice(0, 10);
  if (p.month < today.slice(0, 7)) throw new ContentAiError("That month has already passed.");
  const counts = p.counts;
  for (const t of PLAN_TYPES) if (!Number.isInteger(counts[t.key]) || counts[t.key] < 0 || counts[t.key] > 40) throw new ContentAiError(`Enter a number from 0 to 40 for ${t.label.toLowerCase()}.`);
  const total = counts.REEL + counts.LONG_VIDEO + counts.STATIC_CREATIVE;
  if (total < 1) throw new ContentAiError("There is nothing left to plan for this month. Enter how many posts of each kind to write.");
  if (total > 60) throw new ContentAiError("Plan up to 60 posts at a time.");
  if ((p.monthBrief ?? "").length > 4000) throw new ContentAiError("The month's brief is too long.");
  const client = await db.client.findFirst({ where: { id: p.clientId, organizationId: p.organizationId } });
  if (!client) throw new ContentAiError("Client not found.");
  const profile = await db.clientContentProfile.findUnique({ where: { clientId: client.id } });
  if (!profile || (profile.about ?? "").trim().length < 20) throw new ContentAiError("Fill in the client's content profile first: at least what the business does. The better the profile, the better the posts.");
  const key = p.apiKey ?? (await getKey(db, p.organizationId, "ANTHROPIC"));
  if (!key) throw new ContentAiError("AI planning is not configured: a Super Admin adds the Anthropic API key in Settings → Integrations.");
  const slots = buildSlots({ month: p.month, counts, platforms: profile.platforms, from: p.month === today.slice(0, 7) ? today : undefined });
  const costMonth = today.slice(0, 7);
  await assertUnderCap(db, client.id, costMonth, Number(profile.monthlyCapUsd), 0.5);

  const monthLabel = new Date(p.month + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const { recentTitles, hashtagGroups } = await planMemory(db, p.organizationId, client.id, p.month);
  const designs = Boolean(p.designs) && counts.STATIC_CREATIVE > 0;
  let parsed: { posts?: { slot: number; title: string; caption: string; hashtags: string; brief: string; onImage?: OnImage }[] }, cost: number;
  try {
    ({ data: parsed, cost } = await askClaude<typeof parsed>({ key, maxTokens: 64000, schema: planSchema(designs), fetchImpl: p.fetchImpl, timeoutMs: 300_000,
      prompt: planPrompt({ clientName: client.name, clientType: client.clientType, month: p.month, monthLabel, profile, monthBrief: p.monthBrief ?? "", slots, recentTitles, hashtagGroups, designs }) }));
  } catch (e) {
    if (e instanceof ContentAiError && /cut off/.test(e.message)) throw new ContentAiError("The plan was cut off. Plan fewer posts at a time.");
    throw e;
  }
  const bySlot = new Map((parsed.posts ?? []).filter((x) => Number.isInteger(x.slot) && x.slot >= 0 && x.slot < slots.length && x.title?.trim() && x.caption?.trim()).map((x) => [x.slot, x]));
  if (bySlot.size < slots.length) {
    await db.contentAiRun.create({ data: { organizationId: p.organizationId, clientId: client.id, month: costMonth, kind: "PLAN", planMonth: p.month, postCount: 0, estimatedCostUsd: cost.toFixed(4), createdById: p.actorId } });
    throw new ContentAiError(`Claude wrote ${bySlot.size} of ${slots.length} posts, so nothing was saved. Try again.`);
  }

  const run = await db.contentAiRun.create({ data: { organizationId: p.organizationId, clientId: client.id, month: costMonth, kind: "PLAN", planMonth: p.month, postCount: slots.length, estimatedCostUsd: cost.toFixed(4), createdById: p.actorId } });
  const made: string[] = [];
  try {
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i], x = bySlot.get(i)!;
      const item = await createContent(db, {
        organizationId: p.organizationId, clientId: client.id, createdById: p.actorId, title: x.title.trim().slice(0, 200), copy: x.caption.trim().slice(0, 5000), hashtags: (x.hashtags ?? "").trim().slice(0, 500),
        platforms: s.platforms, postType: s.postType, plannedDate: s.date, plannedTime: s.time, brief: (x.brief ?? "").trim().slice(0, 3000),
      });
      made.push(item.id);
      if (designs && s.postType === "STATIC" && x.onImage) {
        const w = planDesignWords(x.onImage);
        if (w) await db.contentDesign.create({ data: { organizationId: p.organizationId, itemId: item.id, kind: "SINGLE", sizes: ["PORTRAIT"], createdById: p.actorId, ...w } });
      }
    }
    await db.contentItem.updateMany({ where: { id: { in: made } }, data: { aiRunId: run.id } });
  } catch (e) {
    await db.contentItem.deleteMany({ where: { id: { in: made } } });
    await db.contentAiRun.update({ where: { id: run.id }, data: { postCount: 0, undoneAt: new Date() } });
    if (e instanceof ContentError) throw new ContentAiError(e.message);
    throw e;
  }
  // The client's project manager hears about it when someone else planned the month
  if (client.projectManagerId && client.projectManagerId !== p.actorId) {
    await notify(db, client.projectManagerId, { kind: "content.ai_plan", title: `${slots.length} draft posts planned for ${client.name}`, body: `${monthLabel}: AI drafted the month. Review, assign makers and send them on.`, link: `/content?client=${client.id}&m=${p.month}` }).catch(() => undefined);
  }
  return { runId: run.id, created: made.length, estimatedCostUsd: cost };
}

// Removes the posts of one AI plan that nobody has touched (still a draft, still the first version). Edited or moved-on posts stay.
export async function undoPlan(db: Db, p: { organizationId: string; runId: string }) {
  const run = await db.contentAiRun.findFirst({ where: { id: p.runId, organizationId: p.organizationId, kind: "PLAN" } });
  if (!run) throw new ContentAiError("Plan not found.");
  if (run.undoneAt) throw new ContentAiError("This plan was already discarded.");
  const where = { organizationId: p.organizationId, aiRunId: run.id, status: "DRAFT", version: 1, taskId: null };
  const gone = (await db.contentItem.findMany({ where, select: { id: true } })).map((x) => x.id);
  const r = await db.contentItem.deleteMany({ where: { ...where, id: { in: gone } } });
  // Their drawn designs go too (files soft deleted, so the retention purge removes the bytes later)
  if (gone.length) {
    await db.contentDesign.deleteMany({ where: { organizationId: p.organizationId, itemId: { in: gone } } });
    await db.storedFile.updateMany({ where: { organizationId: p.organizationId, ownerType: "CONTENT", ownerId: { in: gone }, deletedAt: null }, data: { deletedAt: new Date() } });
  }
  const left = await db.contentItem.count({ where: { organizationId: p.organizationId, aiRunId: run.id } });
  if (left === 0) await db.contentAiRun.update({ where: { id: run.id }, data: { undoneAt: new Date() } });
  return { removed: r.count, kept: left };
}

// ---------------------------------------------------------------------------------------------------------------------------
// One image per post, made by Google's image model and attached as a draft file
// ---------------------------------------------------------------------------------------------------------------------------
const ASPECT: Record<string, string> = { REEL: "9:16", STORY: "9:16", VIDEO: "16:9", LIVE: "16:9", STATIC: "4:5", CAROUSEL: "1:1" };

export function imagePrompt(item: { title: string; copy: string; brief: string | null; postType: string }, profile: { visualStyle: string | null; avoid: string | null; about: string | null } | null, client: string | null, note?: string, brandLine?: string | null) {
  return [
    `Create one social media image${client ? ` for the brand ${client}` : ""}.`,
    `Post: ${item.title}`,
    item.brief ? `What the designer was asked to make: ${item.brief}` : `Caption it will sit with: ${item.copy.slice(0, 600)}`,
    profile?.about ? `About the business: ${profile.about.slice(0, 600)}` : null,
    profile?.visualStyle ? `Visual style: ${profile.visualStyle}` : null,
    brandLine ?? null,
    profile?.avoid ? `Never show: ${profile.avoid}` : null,
    note?.trim() ? `Changes asked for this version: ${note.trim()}` : null,
    "Professional, clean composition with room for a headline. Do not draw any words, letters, numbers, logos or watermarks: the team adds text and the logo afterwards. No real people's faces of public figures.",
  ].filter(Boolean).join("\n");
}

export async function generateImage(db: Db, storage: StorageProvider, p: { organizationId: string; itemId: string; actor: FileActor; note?: string; today?: string; fetchImpl?: FetchLike; apiKey?: string }) {
  if ((p.note ?? "").length > 500) throw new ContentAiError("Keep the note under 500 characters.");
  const item = await db.contentItem.findFirst({ where: { id: p.itemId, organizationId: p.organizationId } });
  if (!item) throw new ContentAiError("Post not found.");
  if (!["DRAFT", "INTERNAL_REVIEW", "CHANGES_REQUESTED"].includes(item.status)) throw new ContentAiError("Files can only be added while the post is still being worked on.");
  const key = p.apiKey ?? (await getKey(db, p.organizationId, "GEMINI"));
  if (!key) throw new ContentAiError("AI images are not configured: a Super Admin adds the Google Gemini API key in Settings → Integrations.");
  const profile = item.clientId ? await db.clientContentProfile.findUnique({ where: { clientId: item.clientId } }) : null;
  const client = item.clientId ? await db.client.findUnique({ where: { id: item.clientId }, select: { name: true } }) : null;
  const month = (p.today ?? new Date().toISOString().slice(0, 10)).slice(0, 7);
  if (item.clientId) await assertUnderCap(db, item.clientId, month, Number(profile?.monthlyCapUsd ?? 10), EST_IMAGE_USD);
  const doFetch: FetchLike = p.fetchImpl ?? (fetch as unknown as FetchLike);
  let res: Awaited<ReturnType<FetchLike>>;
  try {
    res = await doFetch(`https://generativelanguage.googleapis.com/v1beta/models/${IMAGE_MODEL}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: imagePrompt(item, profile, client?.name ?? null, p.note, brandPromptLine(await getKit(db, p.organizationId, item.clientId))) }] }],
        generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: ASPECT[item.postType] ?? "1:1" } },
      }),
      signal: AbortSignal.timeout(120_000),
    });
  } catch { throw new ContentAiError("Google could not be reached. Try again in a minute."); }
  type Part = { inlineData?: { mimeType?: string; data?: string }; inline_data?: { mime_type?: string; data?: string } };
  const body = (await res.json().catch(() => null)) as { candidates?: { content?: { parts?: Part[] }; finishReason?: string }[]; promptFeedback?: { blockReason?: string } } | null;
  if (!res.ok) throw new ContentAiError(res.status === 400 || res.status === 403 ? "Google refused the key or the request. Check the Gemini key in Settings → Integrations." : res.status === 429 ? "Google says too many requests or the quota is used up. Try again later." : `Google returned an error (${res.status}). Try again later.`);
  const part = body?.candidates?.[0]?.content?.parts?.find((x) => x.inlineData?.data || x.inline_data?.data);
  const b64 = part?.inlineData?.data ?? part?.inline_data?.data;
  if (!b64) throw new ContentAiError(body?.promptFeedback?.blockReason ? "Google would not make an image for this post. Change the brief and try again." : "Google did not return an image. Try again.");
  const bytes = Buffer.from(b64, "base64");
  const mime = part?.inlineData?.mimeType ?? part?.inline_data?.mime_type ?? "image/png";
  const ext = mime.includes("jpeg") ? "jpg" : "png";
  const file = await saveFile(db, storage, { actor: p.actor, ownerType: "CONTENT", ownerId: item.id, name: `ai-image-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "")}.${ext}`, bytes, category: "AI generated", media: true });
  await db.contentAiRun.create({ data: { organizationId: p.organizationId, clientId: item.clientId ?? "OWN", month, kind: "IMAGE", itemId: item.id, postCount: 1, estimatedCostUsd: EST_IMAGE_USD.toFixed(4), createdById: p.actor.id } });
  return file;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Redo one post: a new caption, a completely different idea, or a caption written for each platform
// ---------------------------------------------------------------------------------------------------------------------------
export const REDO_MODES = ["CAPTION", "IDEA", "PLATFORMS"] as const;
export type RedoMode = (typeof REDO_MODES)[number];

const REDO_SCHEMA = {
  type: "object", additionalProperties: false, required: ["title", "caption", "hashtags", "brief", "platformCaptions"],
  properties: {
    title: { type: "string" }, caption: { type: "string" }, hashtags: { type: "string" }, brief: { type: "string" },
    platformCaptions: { type: "array", items: { type: "object", additionalProperties: false, required: ["platform", "caption"], properties: { platform: { type: "string" }, caption: { type: "string" } } } },
  },
} as const;

// Characters a platform caption may use, leaving room for the hashtags added after it
export const roomFor = (platform: string) => { const l = Math.min(CAPTION_LIMITS[platform] ?? 2200, 2200); return l - (l <= 700 ? 60 : 300); };

export function redoPrompt(p: { mode: RedoMode; note: string; clientName: string | null; profile: Pick<ProfileRow, "brandVoice" | "audience" | "about" | "avoid" | "languages" | "hashtagRules"> | null; item: { title: string; copy: string; hashtags: string | null; brief: string | null; postType: string; platforms: string[]; plannedDate: string | null }; recentTitles: string[] }) {
  const f = p.profile, it = p.item;
  const line = (k: string, v: string | null | undefined) => (v ? `${k}: ${v}` : null);
  const task = p.mode === "CAPTION"
    ? "Rewrite the caption and hashtags with a fresh angle. Keep the same idea, title and brief (return them unchanged). Leave platformCaptions empty."
    : p.mode === "IDEA"
      ? "Replace this post with a completely different idea for the same date, type and platforms: a new title, caption, hashtags and a new brief for the maker. It must not repeat any of the recent posts listed. Leave platformCaptions empty."
      : `Keep the idea, title, main caption, hashtags and brief unchanged (return them as they are). In platformCaptions write one caption for each of these platforms, suited to how people use it: ${it.platforms.map((x) => `${x} (${PLATFORM_META[x]?.label ?? x}, at most ${roomFor(x)} characters, no hashtags)`).join(", ")}.`;
  return [
    `You edit one social media post${p.clientName ? ` for ${p.clientName}` : ""}.`,
    ...(f ? [line("Business", f.about), line("Audience", f.audience), line("Brand voice", f.brandVoice), line("Never say or show", f.avoid), line("Languages", f.languages), line("Hashtag rules", f.hashtagRules)].filter(Boolean) as string[] : []),
    "",
    "The post now:",
    `Title: ${it.title}`, `Type: ${it.postType}`, `Platforms: ${it.platforms.join(", ")}`, it.plannedDate ? `Date: ${it.plannedDate}` : "",
    `Caption: ${it.copy}`, `Hashtags: ${it.hashtags ?? ""}`, `Brief for the maker: ${it.brief ?? ""}`,
    ...(p.recentTitles.length && p.mode === "IDEA" ? ["", "Recent posts for this client (do not repeat):", ...p.recentTitles.slice(0, 40).map((t) => `- ${t}`)] : []),
    "",
    `Task: ${task}`,
    p.note.trim() ? `The project manager asked: ${p.note.trim()}` : "",
    "Never invent prices, discounts, awards, phone numbers or claims the details above do not give you. No hashtags inside captions.",
  ].filter((x) => x !== "").join("\n");
}

export async function redoPost(db: Db, p: { organizationId: string; itemId: string; mode: string; note?: string; actorId: string; today?: string; fetchImpl?: FetchLike; apiKey?: string }) {
  if (!(REDO_MODES as readonly string[]).includes(p.mode)) throw new ContentAiError("Choose what to redo.");
  const mode = p.mode as RedoMode, note = (p.note ?? "").trim();
  if (note.length > 500) throw new ContentAiError("Keep the note under 500 characters.");
  const item = await db.contentItem.findFirst({ where: { id: p.itemId, organizationId: p.organizationId } });
  if (!item) throw new ContentAiError("Post not found.");
  if (!isEditable(item.status)) throw new ContentAiError("This post is with the client or already approved. Withdraw it before changing it.");
  const platforms = item.platforms.length ? item.platforms : [item.platform];
  if (mode === "PLATFORMS" && platforms.length < 2) throw new ContentAiError("This post goes to one platform only. Add another platform first.");
  const key = p.apiKey ?? (await getKey(db, p.organizationId, "ANTHROPIC"));
  if (!key) throw new ContentAiError("AI is not configured: a Super Admin adds the Anthropic API key in Settings → Integrations.");
  const profile = item.clientId ? await db.clientContentProfile.findUnique({ where: { clientId: item.clientId } }) : null;
  const client = item.clientId ? await db.client.findUnique({ where: { id: item.clientId }, select: { name: true } }) : null;
  const month = (p.today ?? new Date().toISOString().slice(0, 10)).slice(0, 7);
  if (item.clientId) await assertUnderCap(db, item.clientId, month, Number(profile?.monthlyCapUsd ?? 10), 0.05);
  const recentTitles = item.clientId ? (await db.contentItem.findMany({ where: { organizationId: p.organizationId, clientId: item.clientId, id: { not: item.id } }, orderBy: { createdAt: "desc" }, take: 40, select: { title: true } })).map((r) => r.title) : [];
  const { data, cost } = await askClaude<{ title: string; caption: string; hashtags: string; brief: string; platformCaptions: { platform: string; caption: string }[] }>({
    key, maxTokens: 16000, schema: REDO_SCHEMA, fetchImpl: p.fetchImpl, timeoutMs: 120_000,
    prompt: redoPrompt({ mode, note, clientName: client?.name ?? null, profile, item: { ...item, platforms }, recentTitles }),
  });
  await db.contentAiRun.create({ data: { organizationId: p.organizationId, clientId: item.clientId ?? "OWN", month, kind: `REDO_${mode}`, itemId: item.id, postCount: 1, estimatedCostUsd: cost.toFixed(4), createdById: p.actorId } });
  if (!data.caption?.trim()) throw new ContentAiError("Claude returned an empty caption. Try again.");
  const edit = mode === "PLATFORMS"
    ? { copy: item.copy, hashtags: item.hashtags ?? "", platformCopy: { ...cleanPlatformCopy(item.platformCopy), ...Object.fromEntries((data.platformCaptions ?? []).filter((x) => platforms.includes(x.platform) && x.caption?.trim()).map((x) => [x.platform, x.caption.trim().slice(0, 5000)])) } }
    : mode === "CAPTION"
      ? { copy: data.caption.trim().slice(0, 5000), hashtags: (data.hashtags ?? "").trim().slice(0, 500) }
      : { copy: data.caption.trim().slice(0, 5000), hashtags: (data.hashtags ?? "").trim().slice(0, 500), title: (data.title ?? "").trim().slice(0, 200) || item.title, brief: (data.brief ?? "").trim().slice(0, 3000), platformCopy: {} };
  try { return await editContent(db, { organizationId: p.organizationId, id: item.id, ...edit }); }
  catch (e) { if (e instanceof ContentError) throw new ContentAiError(e.message); throw e; }
}
