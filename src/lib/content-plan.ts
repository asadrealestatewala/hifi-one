// Content plans made in a spreadsheet (one row per post) brought into the content calendar, plus the creator's
// view of each post: its production stage, its due date and whether it is late. The client sees the same stages.
// Free of Next.js imports so it can be tested against the database.
import type { PrismaClient } from "@prisma/client";
import { ContentError, createContent, transition } from "./content";
import { captionIssues, isDate, isTime } from "./content-rules";
import { notify } from "./notifications";

// ---------- Stages ----------

// What a post's status means to the creator and to the client. "Created" = the file is on the post but it has not gone to the client yet.
export type Stage = "PLANNED" | "CREATED" | "WITH_CLIENT" | "CHANGES" | "APPROVED" | "SCHEDULED" | "POSTED";
export const STAGE_LABEL: Record<Stage, string> = {
  PLANNED: "Planned", CREATED: "Created", WITH_CLIENT: "Sent to Client", CHANGES: "Changes requested", APPROVED: "Approved", SCHEDULED: "Scheduled", POSTED: "Posted",
};
// What the client reads for the same stage: drafts are not theirs to judge yet, so both early stages read "In production".
export const CLIENT_STAGE_LABEL: Record<Stage, string> = {
  PLANNED: "In production", CREATED: "In production", WITH_CLIENT: "Waiting for your approval", CHANGES: "Being revised", APPROVED: "Approved", SCHEDULED: "Scheduled", POSTED: "Posted",
};

export function stageOf(status: string, hasMedia: boolean): Stage {
  switch (status) {
    case "CLIENT_REVIEW": return "WITH_CLIENT";
    case "CHANGES_REQUESTED": return "CHANGES";
    case "APPROVED": return "APPROVED";
    case "SCHEDULED": return "SCHEDULED";
    case "PUBLISHED": return "POSTED";
    default: return hasMedia ? "CREATED" : "PLANNED"; // DRAFT, INTERNAL_REVIEW
  }
}

// Late = past its due date and still not in front of the client (or sent back and not yet re-sent).
const OPEN = ["DRAFT", "INTERNAL_REVIEW", "CHANGES_REQUESTED"];
export function isLate(item: { status: string; dueDate: string | null }, today: string): boolean {
  return Boolean(item.dueDate) && OPEN.includes(item.status) && item.dueDate! < today;
}

// ---------- Posted link ----------

export function cleanPostedUrl(v: string): string | null {
  const s = v.trim();
  if (!s) return null;
  let ok = false;
  try { ok = new URL(s).protocol === "https:"; } catch { ok = false; }
  if (!ok || s.length > 500) throw new ContentError("Paste the post's link (starting with https://).");
  return s;
}

// The link to the live post, saved when someone confirms a post was published by hand. Only on published posts.
export async function setPostedUrl(db: PrismaClient, p: { organizationId: string; id: string; url: string }) {
  const url = cleanPostedUrl(p.url);
  const item = await db.contentItem.findFirst({ where: { id: p.id, organizationId: p.organizationId }, select: { id: true, status: true } });
  if (!item) throw new ContentError("Content not found.");
  if (item.status !== "PUBLISHED") throw new ContentError("Add the link after the post is marked published.");
  return db.contentItem.update({ where: { id: item.id }, data: { postedUrl: url } });
}

// ---------- Send to Client ----------

// One click for the client's project manager: a made post (file or design on it) goes straight to the client.
// The internal review step is still recorded, done by the project manager, so the history reads the same as the long way.
export async function sendToClient(db: PrismaClient, p: { organizationId: string; id: string; actorId: string }) {
  const item = await db.contentItem.findFirst({ where: { id: p.id, organizationId: p.organizationId } });
  if (!item) throw new ContentError("Content not found.");
  const client = item.clientId ? await db.client.findFirst({ where: { id: item.clientId }, select: { projectManagerId: true } }) : null;
  if (!client) throw new ContentError("Only a client's post goes to a client.");
  if (!["DRAFT", "CHANGES_REQUESTED", "INTERNAL_REVIEW"].includes(item.status)) throw new ContentError("This post has already gone to the client.");
  if (client.projectManagerId !== p.actorId) throw new ContentError("Only this client's project manager sends content to the client.");
  if (!(await mediaFlags(db, [item.id])).has(item.id)) throw new ContentError("Add the post's file before sending it to the client.");
  const issues = captionIssues(item);
  if (issues.length) throw new ContentError(issues[0].message);
  const actor = { id: p.actorId, type: "STAFF" as const };
  if (item.status !== "INTERNAL_REVIEW") await transition(db, { organizationId: p.organizationId, id: item.id, actor, to: "INTERNAL_REVIEW", quiet: true });
  return transition(db, { organizationId: p.organizationId, id: item.id, actor, to: "CLIENT_REVIEW" });
}

// ---------- Client progress ----------

// Every post in the client's plan with its stage. Captions of posts still in production are not included: the client sees
// the title, date and type until the post is sent for approval.
export async function clientProgress(db: PrismaClient, clientId: string) {
  const items = await db.contentItem.findMany({
    where: { clientId },
    orderBy: [{ plannedDate: "asc" }, { plannedTime: "asc" }, { createdAt: "asc" }],
    select: { id: true, title: true, plannedDate: true, plannedTime: true, postType: true, status: true, postedUrl: true, publications: { where: { status: "PUBLISHED" }, select: { platform: true, permalink: true } } },
    take: 1000,
  });
  const media = await mediaFlags(db, items.map((i) => i.id));
  return items.map((i) => {
    const stage = stageOf(i.status, media.has(i.id));
    const links = [...(i.postedUrl ? [{ label: "View post", url: i.postedUrl }] : []), ...i.publications.filter((x) => x.permalink).map((x) => ({ label: `View on ${x.platform.charAt(0) + x.platform.slice(1).toLowerCase()}`, url: x.permalink! }))];
    return { id: i.id, title: i.title, plannedDate: i.plannedDate, plannedTime: i.plannedTime, postType: i.postType, stage, links };
  });
}

// Which posts have something made: an uploaded file or a finished design
export async function mediaFlags(db: PrismaClient, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const [files, designs] = await Promise.all([
    db.storedFile.findMany({ where: { ownerType: "CONTENT", ownerId: { in: ids }, deletedAt: null }, select: { ownerId: true }, distinct: ["ownerId"] }),
    db.contentDesign.findMany({ where: { itemId: { in: ids } }, select: { itemId: true }, distinct: ["itemId"] }),
  ]);
  return new Set([...files.map((f) => f.ownerId), ...designs.map((d) => d.itemId)]);
}

// ---------- Reading a plan sheet ----------

export type PlanRow = {
  line: number; ref: string; plannedDate: string; plannedTime: string | null; postType: string; title: string; copy: string; brief: string; sampleUrl: string | null; dueDate: string | null;
};
export type PlanRowError = { line: number; message: string };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
// Headings the sheet uses (first match wins). Only date and product/title are required.
const COLS = {
  date: ["publish date", "date", "posting date"],
  time: ["time pkt", "time"],
  type: ["type"],
  format: ["format"],
  product: ["product", "title", "post"],
  idea: ["idea", "concept"],
  onScreen: ["on screen text"],
  caption: ["caption first line", "caption", "copy"],
  folder: ["drive folder"],
  link: ["folder link", "link", "sample"],
  ads: ["used in ads"],
  due: ["send to client by", "due date", "due"],
  notes: ["notes"],
} as const;

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };
// Dates arrive as 2027-01-24 (Excel date cells) or as text like "24 Jan 2027" / "24/01/2027"
export function parseDate(v: string): string | null {
  const s = v.trim();
  if (isDate(s.slice(0, 10))) return s.slice(0, 10);
  let m = s.match(/^(\d{1,2})[\s-]+([A-Za-z]{3})[a-z]*[\s-]+(\d{4})$/);
  if (m && MONTHS[m[2].toLowerCase()]) { const d = `${m[3]}-${MONTHS[m[2].toLowerCase()]}-${m[1].padStart(2, "0")}`; return isDate(d) ? d : null; }
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) { const d = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; return isDate(d) ? d : null; }
  return null;
}
// "9:00 PM", "21:00", "9 pm" to HH:MM
export function parseTime(v: string): string | null {
  const s = v.trim().toLowerCase();
  if (!s) return null;
  const m = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]); const min = m[2] ?? "00";
  if (m[3] === "pm" && h < 12) h += 12;
  if (m[3] === "am" && h === 12) h = 0;
  const t = `${String(h).padStart(2, "0")}:${min}`;
  return isTime(t) ? t : null;
}
export function postTypeOf(type: string, format: string): string {
  const t = `${norm(type)} ${norm(format)}`;
  if (/\breel\b/.test(t)) return "REEL";
  if (/\bstory\b/.test(t)) return "STORY";
  if (/\bcarousel\b/.test(t)) return "CAROUSEL";
  if (/\b(long video|video)\b/.test(t)) return "VIDEO";
  return "STATIC";
}

export const PLAN_MAX_ROWS = 400;

export function weekBefore(date: string): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - 7);
  return d.toISOString().slice(0, 10);
}

// Finds the heading row (it may sit under a few note lines), then reads one post per row. Blank rows and rows without a date are skipped.
export function planRowsFromSheet(rows: string[][]): { rows: PlanRow[]; errors: PlanRowError[] } {
  const headerAt = rows.findIndex((r) => { const h = r.map(norm); return h.some((x) => (COLS.date as readonly string[]).includes(x)) && h.some((x) => (COLS.product as readonly string[]).includes(x)); });
  if (headerAt < 0) throw new ContentError('No heading row found. The sheet needs at least "Publish date" and "Product" columns.');
  const head = rows[headerAt].map(norm);
  const col = (names: readonly string[]) => { for (const n of names) { const i = head.indexOf(n); if (i >= 0) return i; } return -1; };
  const at = Object.fromEntries(Object.entries(COLS).map(([k, v]) => [k, col(v)])) as Record<keyof typeof COLS, number>;
  const out: PlanRow[] = [], errors: PlanRowError[] = [];
  for (let i = headerAt + 1; i < rows.length; i++) {
    const r = rows[i], line = i + 1;
    const get = (k: keyof typeof COLS) => (at[k] >= 0 ? (r[at[k]] ?? "").trim() : "");
    const rawDate = get("date");
    if ((!rawDate && !get("product")) || /^totals?\b/i.test(rawDate) || /^totals?\b/i.test(r[0] ?? "")) continue; // blank or totals row
    const plannedDate = parseDate(rawDate);
    if (!plannedDate) { if (/^\d|[a-z]{3}/i.test(rawDate)) errors.push({ line, message: `Row ${line}: "${rawDate}" is not a date.` }); continue; }
    const product = get("product"), idea = get("idea");
    if (!product && !idea) { errors.push({ line, message: `Row ${line}: no product or idea.` }); continue; }
    const rawTime = get("time"), plannedTime = rawTime ? parseTime(rawTime) : null;
    if (rawTime && !plannedTime) { errors.push({ line, message: `Row ${line}: "${rawTime}" is not a time.` }); continue; }
    // Due = the "Send to Client by" date, or one week before posting when the sheet has none
    const rawDue = get("due"), dueDate = (rawDue ? parseDate(rawDue) : null) ?? weekBefore(plannedDate);
    const link = get("link").replace(/^=?HYPERLINK\(\s*"([^"]+)".*$/i, "$1");
    const sampleUrl = /^https?:\/\/\S+$/i.test(link) ? link.slice(0, 500) : null;
    const shortIdea = idea.replace(/\s+/g, " ").split(/[:.]/)[0].slice(0, 70);
    const title = [product, shortIdea].filter(Boolean).join(" · ").slice(0, 150);
    const caption = get("caption");
    const brief = [
      idea && `Idea: ${idea}`, get("onScreen") && `On-screen text: ${get("onScreen")}`, get("folder") && `Drive folder: ${get("folder")}`,
      get("ads") && `Used in ads: ${get("ads")}`, get("notes") && `Notes: ${get("notes")}`,
    ].filter(Boolean).join("\n").slice(0, 3000);
    // The reference survives renumbering and edits to the idea or caption: day, time and product
    out.push({
      line, ref: `${plannedDate}#${plannedTime ?? ""}:${norm(product || title).slice(0, 80)}`, plannedDate, plannedTime, postType: postTypeOf(get("type"), get("format")),
      title, copy: (caption || title).slice(0, 5000), brief, sampleUrl, dueDate,
    });
    if (out.length > PLAN_MAX_ROWS) throw new ContentError(`A plan can hold at most ${PLAN_MAX_ROWS} posts. Split the sheet.`);
  }
  return { rows: out, errors };
}

// ---------- Saving a plan ----------

export type ImportResult = { created: number; skipped: number; errors: PlanRowError[] };

// Adds each row as a draft for the client, assigned to the creator, with its due date. A row already imported for this client
// (same reference) is skipped, so a corrected sheet can be imported again. The creator gets one notification, not one per post.
export async function importPlan(
  db: PrismaClient,
  p: { organizationId: string; clientId: string; assignedToId: string | null; createdById: string; platforms: string[]; rows: PlanRow[] },
): Promise<ImportResult> {
  const client = await db.client.findFirst({ where: { id: p.clientId, organizationId: p.organizationId }, select: { id: true, name: true } });
  if (!client) throw new ContentError("Choose a client.");
  const existing = new Set((await db.contentItem.findMany({ where: { clientId: client.id, importRef: { in: p.rows.map((r) => r.ref) } }, select: { importRef: true } })).map((x) => x.importRef));
  const project = await db.project.findFirst({ where: { organizationId: p.organizationId, clientId: client.id, status: "ACTIVE" }, orderBy: { createdAt: "asc" }, select: { id: true } });
  let created = 0, skipped = 0;
  const errors: PlanRowError[] = [];
  for (const r of p.rows) {
    if (existing.has(r.ref)) { skipped++; continue; }
    try {
      const item = await createContent(db, {
        organizationId: p.organizationId, clientId: client.id, projectId: project?.id ?? null, title: r.title, copy: r.copy, platforms: p.platforms, postType: r.postType,
        plannedDate: r.plannedDate, plannedTime: r.plannedTime ?? undefined, assignedToId: p.assignedToId, createdById: p.createdById, brief: r.brief, sampleUrl: r.sampleUrl ?? undefined,
        dueDate: r.dueDate, silent: true,
      });
      await db.contentItem.update({ where: { id: item.id }, data: { importRef: r.ref } });
      existing.add(r.ref);
      created++;
    } catch (e) {
      if (e instanceof ContentError) { errors.push({ line: r.line, message: `Row ${r.line}: ${e.message}` }); continue; }
      throw e;
    }
  }
  if (created > 0 && p.assignedToId && p.assignedToId !== p.createdById) {
    await notify(db, p.assignedToId, { kind: "content.plan", title: `${created} posts were planned for you`, body: `${client.name}: open the content calendar to see what is due first.`, link: `/content?view=sheet&client=${client.id}&m=all` });
  }
  return { created, skipped, errors };
}
