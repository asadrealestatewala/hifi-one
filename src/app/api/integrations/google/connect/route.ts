import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { googleClient, googleLoginUrl, signGoogleState } from "@/lib/google-signin";

export const dynamic = "force-dynamic";

// "Connect with Google" in Settings > Integrations (Super Admin only): sends the person to Google's sign-in for read-only
// Search Console and Analytics access, with a signed 15-minute state that names them and the company.
export async function GET(req: Request) {
  const user = await requirePermission("integrations.manage");
  if (!user.roleKeys.includes("SUPER_ADMIN")) return NextResponse.redirect(new URL("/forbidden", req.url));
  const back = (m: string) => NextResponse.redirect(new URL(`/settings/integrations?error=${encodeURIComponent(m)}`, req.url));
  const client = await googleClient(db, user.organizationId);
  if (!client) return back("Enter the Google sign-in client in Settings → Integrations first.");
  return NextResponse.redirect(googleLoginUrl(client.clientId, signGoogleState({ userId: user.id, organizationId: user.organizationId }, process.env.SESSION_SECRET ?? "")));
}
