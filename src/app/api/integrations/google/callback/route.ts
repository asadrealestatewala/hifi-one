import { NextResponse } from "next/server";
import { audit, requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { appUrl } from "@/lib/email-template-store";
import { finishGoogleLogin, GoogleSignInError, verifyGoogleState } from "@/lib/google-signin";

export const dynamic = "force-dynamic";

// Redirects use APP_URL, not req.url: behind nginx req.url is the internal localhost:3000 address.
// Google sends the person back here after sign-in. The state must be ours, recent, and for the Super Admin who is signed in.
export async function GET(req: Request) {
  const user = await requirePermission("integrations.manage");
  if (!user.roleKeys.includes("SUPER_ADMIN")) return NextResponse.redirect(new URL("/forbidden", appUrl()));
  const url = new URL(req.url);
  const to = (kind: "ok" | "error", m: string) => NextResponse.redirect(new URL(`/settings/integrations?${kind}=${encodeURIComponent(m)}`, appUrl()));
  const state = verifyGoogleState(url.searchParams.get("state") ?? "", process.env.SESSION_SECRET ?? "");
  if (!state || state.userId !== user.id || state.organizationId !== user.organizationId) return to("error", "That sign-in link is not valid any more. Press Connect with Google again.");
  if (url.searchParams.get("error")) return to("error", "Google sign-in was cancelled. Nothing was connected.");
  const code = url.searchParams.get("code") ?? "";
  if (!code) return to("error", "Google did not send a sign-in code. Try again.");
  try {
    const email = await finishGoogleLogin(db, { organizationId: user.organizationId, userId: user.id, code });
    // The audit entry names the account only, never the token
    await audit(user, { action: "integration.key.set", entity: "IntegrationKey", entityId: "GOOGLE_SIGNIN", after: { provider: "GOOGLE_SIGNIN", hint: email || "Google account" } });
    return to("ok", `Google connected${email ? ` as ${email}` : ""}. Run "Search and visit figures" in Settings → Scheduled jobs to bring in the figures now.`);
  } catch (e) {
    if (e instanceof GoogleSignInError) return to("error", e.message);
    console.error("Google sign-in failed", e);
    return to("error", "Google sign-in failed. Try again.");
  }
}
