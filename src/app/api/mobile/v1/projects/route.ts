import { db } from "@/lib/db";
import { companyToday, isResponse, json, requireMobileUser, staffCaller } from "@/lib/mobile-api";
import { projectsOverview } from "@/lib/mobile-work";

export const dynamic = "force-dynamic";

// My open projects (everything with projects.view_all) with progress and what is waiting.
export async function GET(req: Request) {
  const a = await requireMobileUser(req, "projects.view");
  if (isResponse(a)) return a;
  return json(await projectsOverview(db, staffCaller(a.user), await companyToday(a.user.organizationId)));
}
