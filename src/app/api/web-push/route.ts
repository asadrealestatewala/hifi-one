import { audit, requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { sameSite } from "@/lib/same-site";
import { parseSubscription, removeSubscription, saveSubscription, vapidKeys } from "@/lib/web-push";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };

// Phone and browser alerts for the signed-in person (staff, Clients, vendors). GET gives the public key the browser needs,
// POST saves this browser's subscription to the person, DELETE removes it. The person always comes from the session.
// While viewing as someone else nothing is saved: alerts belong to the real owner of the phone.
export async function GET() {
  await requireSession();
  return Response.json({ publicKey: vapidKeys().publicKey }, { headers: noStore });
}

export async function POST(req: Request) {
  const user = await requireSession();
  if (!sameSite(req)) return Response.json({ error: "Not allowed." }, { status: 403, headers: noStore });
  if (user.viewAsPerson) return Response.json({ error: "Alerts cannot be turned on while viewing as someone else." }, { status: 409, headers: noStore });
  const sub = parseSubscription(await req.json().catch(() => null));
  if (!sub) return Response.json({ error: "This browser sent an alert address we do not accept." }, { status: 400, headers: noStore });
  const row = await saveSubscription(db, user.id, sub, req.headers.get("user-agent") ?? "");
  await audit(user, { action: "alerts.device_on", entity: "WebPushSubscription", entityId: row.id, after: { device: row.device } });
  return Response.json({ ok: true, device: row.device }, { headers: noStore });
}

export async function DELETE(req: Request) {
  const user = await requireSession();
  if (!sameSite(req)) return Response.json({ error: "Not allowed." }, { status: 403, headers: noStore });
  const body = (await req.json().catch(() => null)) as { endpoint?: unknown } | null;
  if (typeof body?.endpoint !== "string") return Response.json({ error: "Missing address." }, { status: 400, headers: noStore });
  if (user.viewAsPerson) return Response.json({ error: "Not while viewing as someone else." }, { status: 409, headers: noStore });
  const r = await removeSubscription(db, user.id, body.endpoint);
  if (r.count) await audit(user, { action: "alerts.device_off", entity: "WebPushSubscription", after: { removed: r.count } });
  return Response.json({ ok: true }, { headers: noStore });
}
