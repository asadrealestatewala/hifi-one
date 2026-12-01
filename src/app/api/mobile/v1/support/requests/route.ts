import { db } from "@/lib/db";
import { isResponse, json, requireMobileUser, staffCaller } from "@/lib/mobile-api";
import { supportList } from "@/lib/mobile-work";

export const dynamic = "force-dynamic";

// Client support requests for the team: ?mine=1 for mine, ?done=1 for resolved and closed.
export async function GET(req: Request) {
  const a = await requireMobileUser(req, "support.view");
  if (isResponse(a)) return a;
  const sp = new URL(req.url).searchParams;
  return json(await supportList(db, staffCaller(a.user), { mine: sp.get("mine") === "1", done: sp.get("done") === "1" }));
}
