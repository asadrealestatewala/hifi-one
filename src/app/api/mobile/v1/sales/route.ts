import { db } from "@/lib/db";
import { companyZone, isResponse, json, requireMobileUser, staffCaller } from "@/lib/mobile-api";
import { salesToday } from "@/lib/mobile-sales";

export const dynamic = "force-dynamic";

// The Sales home: my follow-ups due today or overdue, my daily goal, and (crm.view_all) the team's day.
export async function GET(req: Request) {
  const a = await requireMobileUser(req, "crm.view");
  if (isResponse(a)) return a;
  return json(await salesToday(db, staffCaller(a.user), await companyZone(a.user.organizationId)));
}
