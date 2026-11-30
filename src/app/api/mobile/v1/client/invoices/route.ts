import { db } from "@/lib/db";
import { clientInvoices } from "@/lib/mobile-client";
import { isResponse, json, requireMobileClient } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

// Issued invoices only (no drafts or cancelled ones), with what is still due.
export async function GET(req: Request) {
  const a = await requireMobileClient(req);
  if (isResponse(a)) return a;
  return json({ invoices: await clientInvoices(db, a.user) });
}
