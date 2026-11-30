import { revokeSessionToken } from "@/lib/auth";
import { isResponse, json, requireMobileAccount } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const a = await requireMobileAccount(req);
  if (isResponse(a)) return a;
  await revokeSessionToken(a.token);
  return json({ ok: true });
}
