import Link from "next/link";
import { db } from "@/lib/db";
import { BOOKING_LABEL, STATUS_LABEL, STOP_LABEL, formatWhen } from "@/lib/discovery";
import { getCalendar } from "@/lib/working-calendar";
import { Badge, ConfirmButton } from "@/components/ui";
import { bookingOutcomeAction, sendInviteAction, stopInviteAction } from "../discovery/actions";

// The discovery call invite on a lead's page: whether it was sent, opened and clicked, the booked call, and what staff can do next.
// The page that renders it has already checked the person may see this lead.
export default async function DiscoveryPanel({ lead, canEdit }: { lead: { id: string; organizationId: string; email: string | null }; canEdit: boolean }) {
  const inv = await db.discoveryInvite.findUnique({ where: { leadId: lead.id }, include: { bookings: { orderBy: { createdAt: "desc" }, take: 5 } } });
  if (!inv && !(canEdit && lead.email)) return null;
  const cal = await getCalendar(db, lead.organizationId);
  const when = (d: Date) => formatWhen(d, cal.timezone, false);
  const now = new Date();
  const hosts = new Map((await db.user.findMany({ where: { id: { in: inv?.bookings.map((b) => b.hostId) ?? [] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const outcome = (bookingId: string, status: string, label: string, confirm?: string) => (
    <form action={bookingOutcomeAction}><input type="hidden" name="leadId" value={lead.id} /><input type="hidden" name="bookingId" value={bookingId} /><input type="hidden" name="status" value={status} />
      {confirm ? <ConfirmButton title="Cancel this call?" message={confirm} confirmLabel="Cancel the call">{label}</ConfirmButton> : <button className="btn-ghost">{label}</button>}
    </form>
  );
  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Discovery call</h2><Link className="text-xs text-muted hover:underline" href="/leads/discovery">All discovery calls</Link></div>
      {!inv ? (
        <form action={sendInviteAction} className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <input type="hidden" name="leadId" value={lead.id} />
          <span className="text-muted">No invite sent. Invite them to book a free 15 or 30 minute call.</span>
          <button className="btn-ghost">Send invite</button>
        </form>
      ) : (
        <>
          <dl className="grid gap-2 text-sm sm:grid-cols-4">
            <div><dt className="text-xs text-muted">Invite</dt><dd>{inv.sentAt ? when(inv.sentAt) : <Badge tone="warning">{STATUS_LABEL[inv.status].toLowerCase()}</Badge>}{inv.nudgesSent > 0 && <span className="block text-xs text-muted">{inv.nudgesSent} reminder{inv.nudgesSent === 1 ? "" : "s"}</span>}</dd></div>
            <div><dt className="text-xs text-muted">Opened</dt><dd>{inv.firstOpenedAt ? `${inv.openCount} time${inv.openCount === 1 ? "" : "s"}, first ${when(inv.firstOpenedAt)}` : "not yet"}</dd></div>
            <div><dt className="text-xs text-muted">Clicked booking link</dt><dd>{inv.firstClickedAt ? when(inv.firstClickedAt) : "not yet"}</dd></div>
            <div><dt className="text-xs text-muted">Status</dt><dd>{STATUS_LABEL[inv.status]}{inv.stopReason && <span className="block text-xs text-muted">{STOP_LABEL[inv.stopReason]}</span>}</dd></div>
          </dl>
          {inv.bookings.length > 0 && (
            <ul className="divide-y divide-border text-sm">{inv.bookings.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><span className="font-medium">{when(b.startsAt)}</span>, {b.durationMin} min with {hosts.get(b.hostId) ?? "the host"}
                  {b.note && <span className="block text-xs text-muted">Their note: {b.note}</span>}
                  {b.whatsapp && <span className="block text-xs text-muted">WhatsApp: {b.whatsapp}</span>}
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <Badge tone={b.status === "BOOKED" ? "primary" : b.status === "ATTENDED" ? "success" : b.status === "NO_SHOW" ? "danger" : "neutral"}>{b.cancelledBy === "RESCHEDULED" ? "moved" : BOOKING_LABEL[b.status].toLowerCase()}</Badge>
                  {b.status === "BOOKED" && b.meetingId && <Link className="btn-ghost" href={`/meetings/${b.meetingId}`}>Open meeting</Link>}
                  {canEdit && b.status === "BOOKED" && b.startsAt <= now && <>{outcome(b.id, "ATTENDED", "Attended")}{outcome(b.id, "NO_SHOW", "No-show")}</>}
                  {canEdit && b.status === "BOOKED" && b.startsAt > now && outcome(b.id, "CANCELLED", "Cancel", "The meeting is cancelled. Tell the Client yourself; they can pick a new time from their booking link.")}
                </span>
              </li>
            ))}</ul>
          )}
          {canEdit && (inv.status === "QUEUED" || inv.status === "SENT") && (
            <form action={stopInviteAction}><input type="hidden" name="leadId" value={lead.id} />
              <ConfirmButton title="Stop the discovery call emails?" message="No more invites or reminders go to this lead. A call they already booked stays." confirmLabel="Stop">Stop emails</ConfirmButton>
            </form>
          )}
          {canEdit && (inv.status === "STOPPED" || inv.status === "FAILED") && inv.stopReason !== "UNSUBSCRIBED" && (
            <form action={sendInviteAction}><input type="hidden" name="leadId" value={lead.id} /><button className="btn-ghost">Send the invite again</button></form>
          )}
        </>
      )}
    </section>
  );
}
