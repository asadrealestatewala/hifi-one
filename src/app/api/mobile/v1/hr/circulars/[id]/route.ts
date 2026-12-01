import { db } from "@/lib/db";
import { hrCircular, staffMessage } from "@/lib/mobile-staff";
import { isResponse, json, requireMobileUser, staffCaller } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

// One circular and who has read it.
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await requireMobileUser(req, "circulars.send");
  if (isResponse(a)) return a;
  const { id } = await ctx.params;
  try { return json(await hrCircular(db, staffCaller(a.user), id)); } catch (e) {
    const m = staffMessage(e);
    if (m) return json({ error: m }, 404);
    throw e;
  }
}
