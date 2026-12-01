import { db } from "@/lib/db";
import { hrToday } from "@/lib/mobile-staff";
import { isResponse, json, requireMobileUser, staffCaller } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

// HR's board for today: everyone grouped as late, absent, not in yet, in, out for work, on leave.
export async function GET(req: Request) {
  const a = await requireMobileUser(req, "attendance.view_all");
  if (isResponse(a)) return a;
  return json(await hrToday(db, staffCaller(a.user)));
}
