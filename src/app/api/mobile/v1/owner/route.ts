import { db } from "@/lib/db";
import { companyToday, isResponse, json, requireMobileUser, staffCaller } from "@/lib/mobile-api";
import { ownerToday } from "@/lib/mobile-office";

export const dynamic = "force-dynamic";

// The company at a glance, from the same loaders as the website's dashboard.
export async function GET(req: Request) {
  const a = await requireMobileUser(req, "dashboard.executive");
  if (isResponse(a)) return a;
  return json(await ownerToday(db, staffCaller(a.user), await companyToday(a.user.organizationId)));
}
