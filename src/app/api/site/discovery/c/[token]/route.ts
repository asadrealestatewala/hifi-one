import { db } from "@/lib/db";
import { isToken, recordClick } from "@/lib/discovery";

export const dynamic = "force-dynamic";

// The "Book my free call" button in a discovery call email: records the click, then opens the booking page. The redirect is
// relative, never built from the request URL (behind nginx that would be localhost).
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isToken(token)) return new Response(null, { status: 302, headers: { location: "/site/contact" } });
  await recordClick(db, token).catch((e) => console.error("discovery click", e));
  return new Response(null, { status: 302, headers: { location: `/site/book/${token}`, "cache-control": "no-store" } });
}
