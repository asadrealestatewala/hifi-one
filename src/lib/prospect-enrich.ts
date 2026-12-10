// After a Google search: read each new business's website (emails, website signals and scores), write AI insights, then copy the rows
// to the Google Sheet when one is set. Runs in the background after the search page has answered; the search row carries its state
// (enrichStatus RUNNING, DONE or FAILED, with a plain note) so the page can say what happened. Free of Next.js imports.
import type { PrismaClient } from "@prisma/client";
import { drainWebsiteChecks, queueChecks, type Deps } from "./website-checks";
import { InsightsError, writeInsights } from "./prospect-insights";
import { syncSearchToSheet } from "./prospect-sheet";
import { isConfigured } from "./integration-keys";
import type { FetchLike } from "./content-ai";
import type { Actor } from "./prospector";

type Db = PrismaClient;
export type EnrichDeps = { checks?: Partial<Deps>; claudeFetch?: FetchLike; sheetFetch?: typeof fetch; now?: Date };

export async function enrichSearch(db: Db, p: { actor: Actor; searchId: string; deps?: EnrichDeps }): Promise<{ status: "DONE" | "FAILED"; note: string }> {
  const org = p.actor.organizationId;
  const search = await db.prospectSearch.findFirst({ where: { id: p.searchId, organizationId: org } });
  if (!search) return { status: "FAILED", note: "Search not found." };
  await db.prospectSearch.update({ where: { id: search.id }, data: { enrichStatus: "RUNNING", enrichNote: null } });
  const notes: string[] = [];
  try {
    const ids = (await db.prospect.findMany({ where: { organizationId: org, searchId: search.id }, select: { id: true } })).map((r) => r.id);
    if (ids.length) {
      // 1. Websites: emails, website signals, PageSpeed scores (the same check as the Check websites button)
      await queueChecks(db, p.actor, ids, { now: p.deps?.now });
      await drainWebsiteChecks(db, { organizationId: org, maxBatches: 40, deps: p.deps?.checks });
      const withSite = await db.prospect.count({ where: { id: { in: ids }, website: { not: null } } });
      const withEmail = await db.prospect.count({ where: { id: { in: ids }, email: { not: null } } });
      notes.push(`Emails found for ${withEmail} of ${ids.length} businesses (${withSite} have a website).`);
      // 2. AI insights, when the Anthropic key is saved
      if (await isConfigured(db, org, "ANTHROPIC")) {
        try {
          const r = await writeInsights(db, { organizationId: org, ids, fetchImpl: p.deps?.claudeFetch, now: p.deps?.now });
          notes.push(`AI insights written for ${r.written}${r.failed ? `, ${r.failed} could not be written${r.error ? ` (${r.error})` : ""}` : ""}; about $${r.costUsd.toFixed(2)}.`);
        } catch (e) { if (!(e instanceof InsightsError)) throw e; notes.push(e.message); }
      } else notes.push("AI insights are off: a Super Admin adds the Anthropic key in Settings → Integrations.");
    }
    // 3. Google Sheet copy
    const sheet = await syncSearchToSheet(db, { organizationId: org, searchId: search.id, fetch: p.deps?.sheetFetch, now: p.deps?.now });
    if (sheet.status !== "off") notes.push(sheet.status === "ok" ? sheet.message : `Not copied to the Google Sheet: ${sheet.message}`);
    const note = notes.join(" ").slice(0, 1000);
    await db.prospectSearch.update({ where: { id: search.id }, data: { enrichStatus: "DONE", enrichNote: note, enrichedAt: p.deps?.now ?? new Date() } });
    return { status: "DONE", note };
  } catch (e) {
    console.error("Prospector enrichment failed", e);
    const note = "Finding emails and writing insights stopped on an unexpected error. Tick the businesses and use Check websites or Write AI insights to try again.";
    await db.prospectSearch.update({ where: { id: search.id }, data: { enrichStatus: "FAILED", enrichNote: note, enrichedAt: new Date() } });
    return { status: "FAILED", note };
  }
}
