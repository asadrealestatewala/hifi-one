import { db } from "@/lib/db";
import { myTeam } from "@/lib/mobile-staff";
import { isResponse, json, requireMobileUser, staffCaller } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

// A manager's direct reports today: who is in, late, out or on leave, with their open and overdue tasks.
export async function GET(req: Request) {
  const a = await requireMobileUser(req, "leave.approve");
  if (isResponse(a)) return a;
  return json(await myTeam(db, staffCaller(a.user)));
}
