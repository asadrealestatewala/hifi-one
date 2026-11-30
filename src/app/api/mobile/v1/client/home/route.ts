import { db } from "@/lib/db";
import { clientHome } from "@/lib/mobile-client";
import { isResponse, json, publicUser, requireMobileClient } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

// The client's home screen: what is due, what waits for them, their project manager.
export async function GET(req: Request) {
  const a = await requireMobileClient(req);
  if (isResponse(a)) return a;
  return json({ user: publicUser(a.user), ...(await clientHome(db, a.user)) });
}
