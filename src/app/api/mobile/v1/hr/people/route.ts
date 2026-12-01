import { db } from "@/lib/db";
import { hrPeople } from "@/lib/mobile-staff";
import { isResponse, json, requireMobileUser, staffCaller } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

// The staff directory, 30 at a time: ?q= searches name, designation and staff number; ?page= pages. No CNIC or bank details.
export async function GET(req: Request) {
  const a = await requireMobileUser(req, "hr.view");
  if (isResponse(a)) return a;
  const sp = new URL(req.url).searchParams;
  return json(await hrPeople(db, staffCaller(a.user), { q: sp.get("q") ?? "", page: Number(sp.get("page") ?? 1) || 1 }));
}
