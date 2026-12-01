import { db } from "@/lib/db";
import { createLeadRecord } from "@/lib/lead-actions";
import { isResponse, json, readJson, requireMobileUser, staffCaller, str } from "@/lib/mobile-api";
import { salesLeads } from "@/lib/mobile-sales";

export const dynamic = "force-dynamic";

// My leads (managers: all), searchable, 30 per page. ?q= &page= &closed=1
export async function GET(req: Request) {
  const a = await requireMobileUser(req, "crm.view");
  if (isResponse(a)) return a;
  const u = new URL(req.url).searchParams;
  return json(await salesLeads(db, staffCaller(a.user), { q: u.get("q") ?? "", page: Number(u.get("page") ?? 1) || 1, closed: u.get("closed") === "1" }));
}

// Add a lead: the same checks as the website (duplicates, phone format), assigned to the caller, first stage.
export async function POST(req: Request) {
  const a = await requireMobileUser(req, "crm.edit");
  if (isResponse(a)) return a;
  const b = await readJson(req);
  const input = Object.fromEntries(["name", "company", "phone", "email", "city", "country", "source", "serviceInterest", "preferredContact"].map((k) => [k, str(b[k], 500)]));
  const r = await createLeadRecord(a.user, { ...input, confirmDuplicate: b.confirmDuplicate === true }, { via: "mobile" });
  if (!r.ok) return json({ error: r.error, duplicate: r.duplicate ? { leadId: r.duplicate.existingLeadId, canConfirm: r.duplicate.canConfirm } : null }, 409);
  return json({ leadId: r.leadId });
}
