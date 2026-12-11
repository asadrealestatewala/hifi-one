import { db } from "@/lib/db";
import { DiscoveryError, book, cancelByClient } from "@/lib/discovery";
import { limiter } from "@/lib/rate-limit";
import { sameSite } from "@/lib/same-site";

export const dynamic = "force-dynamic";

// The booking page's buttons. Public by design: the secret token in the address identifies the invite. Same-site, size and rate limited;
// every value is checked again by the service (the slot must still be free and inside the rules).
const reply = (body: unknown, status: number) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

async function guard(req: Request) {
  if (!sameSite(req)) return reply({ ok: false, error: "Not allowed." }, 403);
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  if (!limiter("discovery-book", 20, 3_600_000).take(ip)) return reply({ ok: false, error: "Too many attempts. Please try again later, or reply to our email." }, 429);
  return null;
}

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const refused = await guard(req);
  if (refused) return refused;
  const raw = await req.text();
  if (raw.length > 5000) return reply({ ok: false, error: "Too long." }, 413);
  let input: Record<string, unknown>;
  try { input = JSON.parse(raw); } catch { return reply({ ok: false, error: "Could not read the form." }, 400); }
  const { token } = await params;
  try {
    const r = await book(db, token, { startsAt: String(input.startsAt ?? ""), durationMin: Number(input.durationMin), timezone: String(input.timezone ?? ""), note: String(input.note ?? ""), whatsapp: String(input.whatsapp ?? "") });
    return reply({ ok: true, ...r }, 200);
  } catch (e) {
    if (e instanceof DiscoveryError) return reply({ ok: false, error: e.message }, e.status);
    console.error("discovery booking", e);
    return reply({ ok: false, error: "Something went wrong on our side. Please reply to our email and we'll book it for you." }, 500);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const refused = await guard(req);
  if (refused) return refused;
  const { token } = await params;
  try {
    await cancelByClient(db, token);
    return reply({ ok: true }, 200);
  } catch (e) {
    if (e instanceof DiscoveryError) return reply({ ok: false, error: e.message }, e.status);
    throw e;
  }
}
