import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { csvResponse } from "@/lib/lists";
import { prospectExport } from "@/lib/prospect-export";

export const dynamic = "force-dynamic";

// Every prospect the person can see matching the filters on screen, as CSV. Same permission and scope as the Prospector list.
export async function GET(req: Request) {
  const user = await requirePermission("crm.view");
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  return csvResponse(prospectExport(db, user, sp, { mine: sp.mine === "1" }));
}
