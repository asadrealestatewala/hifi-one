import { audit } from "@/lib/auth";
import { db } from "@/lib/db";
import { hrPerson, issueFromPhone, returnFromPhone, staffMessage } from "@/lib/mobile-staff";
import { isResponse, json, readJson, requireMobileUser, staffCaller, str } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

const fail = (e: unknown) => {
  const m = staffMessage(e);
  if (m) return json({ error: m }, m === "You do not have access to this." ? 403 : m === "Person not found." ? 404 : 409);
  throw e;
};

// One person: contact details, this month's attendance (attendance.view_all), leave balances, company items (assets.custody).
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await requireMobileUser(req, "hr.view");
  if (isResponse(a)) return a;
  const { id } = await ctx.params;
  try { return json(await hrPerson(db, staffCaller(a.user), id)); } catch (e) { return fail(e); }
}

// { issueAssetId } hands an item in stock to this person; { returnAssetId, condition, note? } takes one back.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await requireMobileUser(req, "assets.custody");
  if (isResponse(a)) return a;
  const { id } = await ctx.params;
  const b = await readJson(req);
  const u = staffCaller(a.user);
  try {
    // an item taken back must be with this person, so a stale screen cannot take back someone else's item
    if (typeof b.returnAssetId === "string" && !(await db.asset.findFirst({ where: { id: b.returnAssetId, organizationId: u.organizationId, assignedToId: id }, select: { id: true } }))) {
      return json({ error: "That item is not with this person any more." }, 409);
    }
    const r = typeof b.issueAssetId === "string"
      ? await issueFromPhone(db, u, { assetId: str(b.issueAssetId, 60), userId: id })
      : await returnFromPhone(db, u, { assetId: str(b.returnAssetId, 60), condition: str(b.condition, 20), note: str(b.note, 500) });
    await audit(a.user, { ...r.audit, after: { ...r.audit.after, via: "mobile" } });
    return json({ message: r.message, ...(await hrPerson(db, u, id)) });
  } catch (e) { return fail(e); }
}
