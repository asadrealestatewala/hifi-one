"use server";

import { notFound, redirect } from "next/navigation";
import { audit, requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { canSeeContentClient } from "@/lib/content-scope";
import { ContentError } from "@/lib/content";
import { PLATFORMS } from "@/lib/content-rules";
import { importPlan, planRowsFromSheet } from "@/lib/content-plan";
import { readWorkbook } from "@/lib/spreadsheet";

const MAX_UPLOAD = 4 * 1024 * 1024;
const back = (q: Record<string, string>): never => redirect(`/content/import?${new URLSearchParams(q).toString()}`);

// Brings a content plan spreadsheet (one post per row) into the calendar as drafts for one client, assigned to the maker.
// Importing the same sheet again adds only rows not imported before.
export async function importPlanAction(formData: FormData): Promise<void> {
  const user = await requirePermission("content.manage");
  const clientId = String(formData.get("clientId") ?? "");
  const assignedToId = String(formData.get("assignedToId") ?? "") || null;
  const platforms = formData.getAll("platforms").map(String).filter((p) => (PLATFORMS as readonly string[]).includes(p));
  const keep = { client: clientId, owner: assignedToId ?? "" };
  if (!clientId) back({ ...keep, error: "Choose the client." });
  if (!(await canSeeContentClient(db, user, clientId))) notFound();
  if (platforms.length === 0) back({ ...keep, error: "Choose at least one platform." });
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) back({ ...keep, error: "Choose the Excel (.xlsx) or CSV file first." });
  const f = file as File;
  if (f.size > MAX_UPLOAD) back({ ...keep, error: "That file is over 4 MB. Check you picked the plan." });
  if (!/\.(xlsx|xlsm|csv)$/i.test(f.name)) back({ ...keep, error: /\.xls$/i.test(f.name) ? "Old .xls files are not supported. Open it in Excel and save as .xlsx." : "Use an Excel (.xlsx) or CSV file." });

  let created = 0, skipped = 0, errors: string[] = [];
  try {
    const sheets = await readWorkbook(Buffer.from(await f.arrayBuffer()), f.name);
    // The plan's own "Content calendar" tab when there is one, else the first tab with a date and product heading
    const named = sheets.find((s) => /content calendar/i.test(s.name));
    let parsed = null as ReturnType<typeof planRowsFromSheet> | null;
    for (const s of named ? [named, ...sheets.filter((x) => x !== named)] : sheets) {
      try { parsed = planRowsFromSheet(s.rows); break; } catch (e) { if (!(e instanceof ContentError)) throw e; }
    }
    if (!parsed) throw new ContentError('No tab with "Publish date" and "Product" headings was found.');
    if (parsed.rows.length === 0) throw new ContentError("No posts were found under the headings.");
    const r = await importPlan(db, { organizationId: user.organizationId, clientId, assignedToId, createdById: user.id, platforms, rows: parsed.rows });
    created = r.created; skipped = r.skipped;
    errors = [...parsed.errors, ...r.errors].map((x) => x.message);
    await audit(user, { action: "content.plan_import", entity: "Client", entityId: clientId, after: { file: f.name, created, skipped, errors: errors.length } });
  } catch (e) {
    if (e instanceof ContentError) back({ ...keep, error: e.message });
    if (e instanceof Error && /xlsx|workbook|read/i.test(e.message)) back({ ...keep, error: e.message });
    throw e;
  }
  back({ ...keep, done: "1", created: String(created), skipped: String(skipped), ...(errors.length ? { errors: errors.slice(0, 15).join("\n"), more: String(Math.max(0, errors.length - 15)) } : {}) });
}
