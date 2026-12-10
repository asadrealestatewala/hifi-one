// Prospector list as CSV: every prospect the person can see that matches the filters on screen (status, search, words, dates), with
// email, reviews count and AI insights. Same scope rules as the list, so an agent exports only their own prospects.
import type { PrismaClient } from "@prisma/client";
import { parseListParams } from "./list-params";
import { orderFor } from "./sort";
import { PROSPECT_SORTS, PROSPECT_STATUSES, prospectWhere, type Actor } from "./prospector";
import { SERVICES } from "./prospect-score";
import type { CsvExport } from "./lists";

const STATUS: Record<string, string> = { NEW: "New", REVIEWED: "Reviewed", ASSIGNED: "Assigned", CONTACTED: "Contacted", NOT_INTERESTED: "Not interested", SENT_TO_CRM: "Converted", DISMISSED: "Dismissed" };
export const EXPORT_HEAD = ["Business", "Type", "Phone", "Email", "Website", "Address", "City", "Country", "Google rating", "Reviews", "Google Maps", "Opportunity score", "Lead with", "AI insights", "Status", "Assigned to", "Search", "Found on"];

export function prospectExport(db: PrismaClient, actor: Actor, sp: Record<string, string | undefined>, opts: { mine?: boolean } = {}): CsvExport {
  const lp = parseListParams(sp, { sorts: Object.keys(PROSPECT_SORTS), statuses: PROSPECT_STATUSES, ids: ["search", "added"] });
  const dateBy = sp.by === "contact" ? "contact" : "added";
  const where = prospectWhere(actor, { q: lp.q, status: lp.status, searchId: lp.ids.search, manual: lp.ids.added === "1", mineOnly: opts.mine, hideDismissed: opts.mine, range: lp.range, dateBy });
  async function* rows(): AsyncGenerator<unknown[][]> {
    for (let skip = 0; ; skip += 500) {
      const batch = await db.prospect.findMany({ where, orderBy: orderFor(lp.sort, PROSPECT_SORTS), skip, take: 500, include: { search: { select: { query: true } } } });
      if (!batch.length) return;
      const names = new Map((await db.user.findMany({ where: { id: { in: batch.map((b) => b.assignedToId).filter(Boolean) as string[] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
      yield batch.map((r) => [
        r.name, r.primaryType?.replace(/_/g, " ") ?? "", r.phone ?? "", r.email ?? "", r.website ?? "", r.address ?? "", r.city ?? "", r.country ?? "",
        r.rating != null ? Number(r.rating) : "", r.ratingCount ?? "", r.mapsUrl ?? "", r.score ?? "",
        r.scoreService ? SERVICES[r.scoreService as keyof typeof SERVICES]?.label ?? r.scoreService : "",
        Array.isArray(r.insights) ? (r.insights as string[]).join(" | ") : "", STATUS[r.status] ?? r.status,
        r.assignedToId ? names.get(r.assignedToId) ?? "" : "", r.search?.query ?? (r.origin === "MANUAL" ? "Added by hand" : ""), r.createdAt.toISOString().slice(0, 10),
      ]);
      if (batch.length < 500) return;
    }
  }
  return { filename: `Prospects-${new Date().toISOString().slice(0, 10)}.csv`, head: EXPORT_HEAD, rows: rows() };
}
