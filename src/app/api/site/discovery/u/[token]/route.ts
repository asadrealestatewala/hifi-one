import { db } from "@/lib/db";
import { DiscoveryError, isToken, unsubscribeInvite } from "@/lib/discovery";
import { limiter } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

// Unsubscribe from discovery call emails. GET (a link in the email footer) only shows the confirmation on the booking page, so mail
// scanners that open links never unsubscribe anyone; POST does it (the page's button, and one-click List-Unsubscribe from mail apps).
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return new Response(null, { status: 302, headers: { location: isToken(token) ? `/site/book/${token}?unsubscribe=1` : "/site/contact" } });
}

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  if (!limiter("discovery-unsub", 20, 3_600_000).take(ip)) return new Response("Too many requests", { status: 429 });
  const { token } = await params;
  try {
    await unsubscribeInvite(db, token);
  } catch (e) {
    if (e instanceof DiscoveryError) return new Response(e.message, { status: e.status });
    throw e;
  }
  // A form on our page follows the redirect; a mail app's one-click POST just needs a 2xx/3xx
  return new Response(null, { status: 303, headers: { location: `/site/book/${token}?unsubscribed=1` } });
}
