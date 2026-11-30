import { db } from "@/lib/db";
import { clientProjects } from "@/lib/mobile-client";
import { isResponse, json, requireMobileClient } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const a = await requireMobileClient(req);
  if (isResponse(a)) return a;
  return json({ projects: await clientProjects(db, a.user) });
}
