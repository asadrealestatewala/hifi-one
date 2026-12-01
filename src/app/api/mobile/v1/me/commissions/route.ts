import { db } from "@/lib/db";
import { isResponse, json, requireMobileUser, staffCaller } from "@/lib/mobile-api";
import { myCommissions } from "@/lib/mobile-office";

export const dynamic = "force-dynamic";

// My own commission statement.
export async function GET(req: Request) {
  const a = await requireMobileUser(req, "commissions.own");
  if (isResponse(a)) return a;
  return json(await myCommissions(db, staffCaller(a.user)));
}
