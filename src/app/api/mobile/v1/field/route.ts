import { db } from "@/lib/db";
import { companyZone, isResponse, json, requireMobileUser, staffCaller } from "@/lib/mobile-api";
import { fieldToday } from "@/lib/mobile-sales";

export const dynamic = "force-dynamic";

// The Field section: an agent's day (field.capture) and every agent's day for managers (field.review).
export async function GET(req: Request) {
  const a = await requireMobileUser(req);
  if (isResponse(a)) return a;
  if (!a.user.permissions.has("field.capture") && !a.user.permissions.has("field.review")) return json({ error: "You do not have access to this." }, 403);
  return json(await fieldToday(db, staffCaller(a.user), await companyZone(a.user.organizationId)));
}
