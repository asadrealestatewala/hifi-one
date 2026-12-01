import { audit } from "@/lib/auth";
import { db } from "@/lib/db";
import { isResponse, json, readJson, requireMobileUser, staffCaller, str } from "@/lib/mobile-api";
import { myVouchers, officeMessage, submitVoucherFromPhone } from "@/lib/mobile-office";

export const dynamic = "force-dynamic";

// My expense vouchers and the categories to submit under.
export async function GET(req: Request) {
  const a = await requireMobileUser(req, "self.expense");
  if (isResponse(a)) return a;
  return json(await myVouchers(db, staffCaller(a.user)));
}

// { date, payee, description, justification?, expenseAccountId, currency, amount }
export async function POST(req: Request) {
  const a = await requireMobileUser(req, "self.expense");
  if (isResponse(a)) return a;
  const b = await readJson(req);
  const u = staffCaller(a.user);
  try {
    const r = await submitVoucherFromPhone(db, u, { date: str(b.date, 10), payee: str(b.payee, 200), description: str(b.description, 500), justification: str(b.justification, 500), expenseAccountId: str(b.expenseAccountId, 60), currency: str(b.currency, 3), amount: str(b.amount, 20) });
    await audit(a.user, { ...r.audit, after: { ...r.audit.after, via: "mobile" } });
    return json({ message: r.message, ...(await myVouchers(db, u)) });
  } catch (e) {
    const m = officeMessage(e);
    if (m) return json({ error: m }, m === "You do not have access to this." ? 403 : 409);
    throw e;
  }
}
