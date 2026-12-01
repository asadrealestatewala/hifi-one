import { audit } from "@/lib/auth";
import { db } from "@/lib/db";
import { scheduleDemo } from "@/lib/demo-bookings";
import { companyZone, isResponse, json, readJson, requireMobileUser, staffCaller, str } from "@/lib/mobile-api";
import { demosWaiting } from "@/lib/mobile-sales";
import { ProspectorError } from "@/lib/prospector";

export const dynamic = "force-dynamic";

// Book (or move) a demo: { scheduledAt: ISO instant, mode: ON_SITE | ONLINE, trainerId?, note? }. The first booking makes the lead.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireMobileUser(req, "prospector.schedule_demo");
  if (isResponse(a)) return a;
  const b = await readJson(req);
  try {
    const r = await scheduleDemo(db, a.user, (await params).id, { scheduledAt: str(b.scheduledAt, 40), trainerId: str(b.trainerId, 60) || null, mode: str(b.mode, 20), note: str(b.note, 1000), timeZone: await companyZone(a.user.organizationId) });
    await audit(a.user, { action: r.rescheduled ? "demo.reschedule" : "demo.schedule", entity: "DemoBooking", entityId: r.bookingId, after: { leadId: r.leadId, linkedExisting: r.linkedExisting, owner: r.owner, via: "mobile" } });
    return json({ message: r.rescheduled ? "Demo moved. The agent and the trainer have been told." : "Demo booked. The business is now a lead of the agent who found it.", ...(await demosWaiting(db, staffCaller(a.user))) });
  } catch (e) {
    if (e instanceof ProspectorError) return json({ error: e.message }, 409);
    throw e;
  }
}
