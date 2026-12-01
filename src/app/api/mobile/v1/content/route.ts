import { db } from "@/lib/db";
import { companyToday, isResponse, json, requireMobileUser, staffCaller } from "@/lib/mobile-api";
import { contentWeek } from "@/lib/mobile-work";

export const dynamic = "force-dynamic";

// The posts planned for a week (?from=YYYY-MM-DD, default today) and what is waiting on me, within the clients I may see.
export async function GET(req: Request) {
  const a = await requireMobileUser(req, "content.view");
  if (isResponse(a)) return a;
  return json(await contentWeek(db, staffCaller(a.user), await companyToday(a.user.organizationId), new URL(req.url).searchParams.get("from") ?? undefined));
}
