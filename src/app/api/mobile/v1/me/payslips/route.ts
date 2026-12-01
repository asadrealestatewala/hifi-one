import { db } from "@/lib/db";
import { isResponse, json, requireMobileUser, staffCaller } from "@/lib/mobile-api";
import { myPayslips } from "@/lib/mobile-office";

export const dynamic = "force-dynamic";

// My own payslips once the run is approved; nobody else's.
export async function GET(req: Request) {
  const a = await requireMobileUser(req, "self.payslip");
  if (isResponse(a)) return a;
  return json({ rows: await myPayslips(db, staffCaller(a.user)) });
}
