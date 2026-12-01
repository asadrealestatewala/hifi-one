import { db } from "@/lib/db";
import { isResponse, json, requireMobileUser, staffCaller } from "@/lib/mobile-api";
import { demosWaiting } from "@/lib/mobile-sales";

export const dynamic = "force-dynamic";

// Demo requests from field visits and calls, for the onboarding team. ?tab=requested|scheduled
export async function GET(req: Request) {
  const a = await requireMobileUser(req, "prospector.schedule_demo");
  if (isResponse(a)) return a;
  const tab = new URL(req.url).searchParams.get("tab") === "scheduled" ? "scheduled" : "requested";
  return json(await demosWaiting(db, staffCaller(a.user), tab));
}
