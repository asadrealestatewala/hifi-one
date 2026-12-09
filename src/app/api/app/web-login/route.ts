import { NextResponse } from "next/server";
import { SESSION_COOKIE, redeemAppWebCode } from "@/lib/auth";
import { claimOnce, safeNextPath } from "@/lib/app-web";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// The in-app browser opens this link from /api/mobile/v1/web-session. A valid, unused code sets the website cookie for the
// app's own session and opens the page; anything else gets a short page asking to go back and try again. Public by design:
// the code is the proof (signed, one minute, one use, bound to a live session). The Location is a path, never rebuilt from
// the request URL (behind the reverse proxy that is http://localhost:3000).
export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const done = await redeemAppWebCode(url.searchParams.get("code") ?? "", claimOnce);
  if (!done) {
    return new NextResponse(
      '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Link expired</title><body style="font-family:system-ui;padding:32px;color:#1e2346"><h1 style="font-size:18px">This link has expired</h1><p>Go back and open the page again.</p></body>',
      { status: 401, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
    );
  }
  await db.auditLog.create({ data: { organizationId: done.user.organizationId, actorId: done.user.id, action: "auth.app_web", entity: "Session", entityId: null } });
  const res = new NextResponse(null, { status: 303, headers: { Location: safeNextPath(url.searchParams.get("next")), "cache-control": "no-store" } });
  res.cookies.set(SESSION_COOKIE, done.token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires: done.expiresAt });
  return res;
}
