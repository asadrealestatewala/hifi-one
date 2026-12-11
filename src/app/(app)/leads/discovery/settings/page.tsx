import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/discovery";
import { getCalendar } from "@/lib/working-calendar";
import { Notice, PageHeader, SubmitButton } from "@/components/ui";
import ScreenTabs from "@/components/shell/ScreenTabs";
import { saveDiscoverySettingsAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function DiscoverySettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const user = await requirePermission("leadsources.manage");
  const sp = await searchParams;
  const org = user.organizationId;
  const [st, cal, staff, mailboxes, stages, sentToday] = await Promise.all([
    getSettings(db, org), getCalendar(db, org),
    db.user.findMany({ where: { organizationId: org, userType: "EMPLOYEE", active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.mailbox.findMany({ where: { organizationId: org, active: true, kind: { not: "PERSONAL" } }, orderBy: { address: "asc" }, select: { id: true, address: true } }),
    db.pipelineStage.findMany({ where: { organizationId: org, isWon: false, isLost: false }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    db.emailMessage.count({ where: { organizationId: org, relatedType: "DISCOVERY", createdAt: { gte: new Date(Date.now() - 86_400_000) } } }),
  ]);
  const field = "grid gap-1 text-sm";
  return (
    <div className="space-y-5 max-w-4xl">
      <PageHeader tabs={<ScreenTabs group="crm-leads" current="/leads/discovery" />} title="Discovery call settings" back={{ href: "/leads/discovery", label: "Discovery calls" }}
        subtitle="Who invites website leads, when Clients can book, and how many emails go out a day." />
      {sp.saved && <Notice kind="ok">{sp.saved}</Notice>}
      {sp.error && <Notice kind="error">{sp.error}</Notice>}
      <form action={saveDiscoverySettingsAction} className="space-y-5">
        <section className="card space-y-3">
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="enabled" defaultChecked={st.enabled} className="mt-1" />
            <span><span className="font-semibold">Send discovery call invites to website leads</span>
              <span className="block text-muted">New contact form leads get the invite within minutes. {st.backfillFrom ? `Past leads were queued on ${st.backfillFrom.toISOString().slice(0, 10)}.` : "The first time this is turned on, open website leads from the last number of days below are invited too, a few at a time."}</span></span>
          </label>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className={field}>Past leads to invite (days)<input className="input" type="number" name="backfillDays" min={0} max={365} defaultValue={st.backfillDays} disabled={Boolean(st.backfillFrom)} /></label>
            <label className={field}>Emails a day (invites and reminders)<input className="input" type="number" name="dailyCap" min={1} max={500} defaultValue={st.dailyCap} /><span className="text-xs text-muted">{sentToday} in the last 24 hours. Keep room for invoices and other mail.</span></label>
            <label className={field}>Reminder emails after (days)<input className="input" name="nudgeDays" defaultValue={st.nudgeDays} placeholder="2,5" /><span className="text-xs text-muted">Stop as soon as they book, reply or unsubscribe.</span></label>
          </div>
          {st.backfillFrom && <input type="hidden" name="backfillDays" value={st.backfillDays} />}
        </section>

        <section className="card space-y-3">
          <h2 className="font-semibold">The host Clients see</h2>
          <div className="flex flex-wrap items-center gap-4">
            {st.hostPhotoUrl ? <img src={st.hostPhotoUrl} alt="" width={64} height={64} className="h-16 w-16 rounded-full object-cover" /> : null}
            <div className="grid flex-1 gap-3 sm:grid-cols-3">
              <label className={field}>Name<input className="input" name="hostName" required maxLength={80} defaultValue={st.hostName} /></label>
              <label className={field}>Title<input className="input" name="hostTitle" maxLength={80} defaultValue={st.hostTitle} /></label>
              <label className={field}>Photo<input className="input" name="hostPhotoUrl" defaultValue={st.hostPhotoUrl ?? ""} placeholder="/site/discovery/host.jpg" /></label>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={field}>Who takes the calls
              <select className="input" name="hostUserId" defaultValue={st.hostUserId ?? ""}>
                <option value="">The first sales manager</option>
                {staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
              <span className="text-xs text-muted">The lead&apos;s own salesperson takes the call when one is assigned. Their calendar decides which times are free.</span>
            </label>
            <label className={field}>Send from
              <select className="input" name="mailboxId" defaultValue={st.mailboxId ?? ""}>
                <option value="">The default sender</option>
                {mailboxes.map((m) => <option key={m.id} value={m.id}>{m.address}</option>)}
              </select>
              <span className="text-xs text-muted">Replies land in this mailbox and stop the reminders. The sender name is the host&apos;s.</span>
            </label>
          </div>
        </section>

        <section className="card space-y-3">
          <h2 className="font-semibold">When Clients can book</h2>
          <p className="text-sm text-muted">Calls are offered inside office hours ({cal.workStart} to {cal.workEnd}, {cal.timezone}) on working days, from the <Link className="underline" href="/settings/calendar">working calendar</Link>. Times that fall outside the Client&apos;s own day are hidden.</p>
          <div className="grid gap-3 sm:grid-cols-4">
            <label className={field}>Lunch starts<input className="input" type="time" name="lunchStart" defaultValue={st.lunchStart} /><span className="text-xs text-muted">{cal.lunchMinutes} minutes, no calls</span></label>
            <label className={field}>Client&apos;s earliest time<input className="input" type="time" name="clientEarliest" defaultValue={st.clientEarliest} /></label>
            <label className={field}>Client&apos;s latest time<input className="input" type="time" name="clientLatest" defaultValue={st.clientLatest} /></label>
            <label className={field}>Working days offered<input className="input" type="number" name="daysAhead" min={1} max={30} defaultValue={st.daysAhead} /></label>
          </div>
          <label className={field}>Move the lead to this stage when they book
            <select className="input sm:max-w-sm" name="bookedStageId" defaultValue={st.bookedStageId ?? ""}>
              <option value="">Leave the stage as it is</option>
              {stages.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
        </section>
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton pendingText="Saving…">Save</SubmitButton>
          <Link className="btn-ghost" href="/settings/email-templates">Edit the email wording</Link>
        </div>
      </form>
    </div>
  );
}
