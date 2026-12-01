import { db } from "@/lib/db";
import { companyToday, isResponse, json, requireMobileUser, staffCaller } from "@/lib/mobile-api";
import { financeToday } from "@/lib/mobile-office";

export const dynamic = "force-dynamic";

// Money in, unpaid invoices by age and vouchers waiting. Read-only: payments and postings stay on the website.
export async function GET(req: Request) {
  const a = await requireMobileUser(req, "finance.view");
  if (isResponse(a)) return a;
  return json(await financeToday(db, staffCaller(a.user), await companyToday(a.user.organizationId)));
}
