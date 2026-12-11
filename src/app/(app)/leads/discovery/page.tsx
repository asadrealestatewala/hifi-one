import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { BOOKING_LABEL, STATUS_LABEL, STOP_LABEL, formatWhen, funnel, getSettings } from "@/lib/discovery";
import { leadScope } from "@/lib/lead-scope";
import { listHref, param } from "@/lib/list-params";
import { mailConfig } from "@/lib/mailer";
import { paging } from "@/lib/paging";
import { getCalendar } from "@/lib/working-calendar";
import { Badge, Chips, Empty, ListToolbar, PageHeader, Pager, SearchBox, Stat } from "@/components/ui";
import ScreenTabs from "@/components/shell/ScreenTabs";

export const dynamic = "force-dynamic";

const FILTERS = ["all", "waiting", "sent", "opened", "clicked", "booked", "attended", "no_show", "stopped"] as const;
type Filter = (typeof FILTERS)[number];
const FILTER_LABEL: Record<Filter, string> = { all: "All", waiting: "Waiting to send", sent: "Not opened", opened: "Opened", clicked: "Clicked", booked: "Upcoming calls", attended: "Attended", no_show: "No-show", stopped: "Stopped" };

function filterWhere(f: Filter, now: Date): Prisma.DiscoveryInviteWhereInput {
  switch (f) {
    case "waiting": return { status: "QUEUED" };
    case "sent": return { status: "SENT", firstOpenedAt: null };
    case "opened": return { firstOpenedAt: { not: null }, firstClickedAt: null, status: { not: "BOOKED" } };
    case "clicked": return { firstClickedAt: { not: null }, status: { not: "BOOKED" } };
    case "booked": return { bookings: { some: { status: "BOOKED", startsAt: { gte: now } } } };
    case "attended": return { bookings: { some: { status: "ATTENDED" } } };
    case "no_show": return { bookings: { some: { status: "NO_SHOW" } } };
    case "stopped": return { status: { in: ["STOPPED", "FAILED"] } };
    default: return {};
  }
}

const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "–");

export default async function DiscoveryCalls({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePermission("crm.view");
  const sp = await searchParams;
  const org = user.organizationId;
  const now = new Date();
  const f = (FILTERS as readonly string[]).includes(sp.f ?? "") ? (sp.f as Filter) : "all";
  const q = param(sp, "q")?.trim().slice(0, 80);
  const pg = paging(sp.page, 25);
  // Agents see the invites of their own leads; managers see all
  const scoped = user.permissions.has("crm.view_all") ? null : (await db.lead.findMany({ where: leadScope(user), select: { id: true } })).map((l) => l.id);
  const base: Prisma.DiscoveryInviteWhereInput = { organizationId: org, ...(scoped ? { leadId: { in: scoped } } : {}) };
  const matching = q ? (await db.lead.findMany({ where: { organizationId: org, OR: [{ name: { contains: q, mode: "insensitive" } }, { company: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] }, select: { id: true }, take: 500 })).map((l) => l.id) : null;
  const where: Prisma.DiscoveryInviteWhereInput = { AND: [base, filterWhere(f, now), ...(matching ? [{ leadId: { in: matching } }] : [])] };
  const [settings, cal, stats, counts, total, rows] = await Promise.all([
    getSettings(db, org), getCalendar(db, org),
    funnel(db, base),
    Promise.all(FILTERS.map((k) => db.discoveryInvite.count({ where: { AND: [base, filterWhere(k, now)] } }))),
    db.discoveryInvite.count({ where }),
    db.discoveryInvite.findMany({ where, orderBy: [{ updatedAt: "desc" }], skip: pg.skip, take: pg.take, include: { bookings: { orderBy: { createdAt: "desc" }, take: 1 } } }),
  ]);
  const leads = new Map((await db.lead.findMany({ where: { id: { in: rows.map((r) => r.leadId) } }, select: { id: true, name: true, company: true, assignedToId: true } })).map((l) => [l.id, l]));
  const hosts = new Map((await db.user.findMany({ where: { id: { in: [...new Set(rows.flatMap((r) => r.bookings.map((b) => b.hostId)))] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const when = (d: Date) => formatWhen(d, cal.timezone, false);
  const href = (over: Record<string, string | undefined>) => listHref("/leads/discovery", { f: f === "all" ? undefined : f, q }, over);
  const canSettings = user.permissions.has("leadsources.manage");

  return (
    <div className="space-y-5">
      <PageHeader tabs={<ScreenTabs group="crm-leads" current="/leads/discovery" />} title="Leads"
        subtitle="Website leads are invited by email to book a free 15 or 30 minute discovery call. See who opened the invite, clicked through and booked."
        actions={canSettings ? <Link className="btn-ghost" href="/leads/discovery/settings">Settings</Link> : undefined} />
      {!settings.enabled && (
        <section className="card text-sm">
          <p className="font-semibold">Invites are turned off</p>
          <p className="text-muted">Nothing is emailed until {canSettings ? <Link className="underline" href="/leads/discovery/settings">invites are turned on</Link> : "an administrator turns invites on"}. Calls already booked still get their reminders.</p>
        </section>
      )}
      {settings.enabled && !mailConfig().transportReady && <section className="card text-sm text-amber-700">Email is not connected, so invites wait until it is. See <Link className="underline" href="/settings/email">Settings › Email</Link>.</section>}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="Invites sent" value={stats.sent} />
        <Stat label="Opened" value={stats.opened} hint={pct(stats.opened, stats.sent)} />
        <Stat label="Clicked the booking link" value={stats.clicked} hint={pct(stats.clicked, stats.sent)} />
        <Stat label="Calls booked" value={stats.booked} hint={pct(stats.booked, stats.sent)} />
        <Stat label="Attended" value={stats.attended} hint={pct(stats.attended, stats.booked)} />
      </section>
      <ListToolbar search={<SearchBox q={q} placeholder="Search name, company or email" hidden={{ f: f === "all" ? undefined : f }} />} />
      <Chips current={f} items={FILTERS.map((k, i) => ({ key: k, label: FILTER_LABEL[k], count: counts[i], href: listHref("/leads/discovery", { q }, { f: k === "all" ? undefined : k }) }))} />
      <section className="card !p-0 overflow-x-auto">
        {rows.length === 0 ? <div className="p-4"><Empty title={f === "all" && !q ? "No invites yet" : "Nothing matches"}>{f === "all" && !q ? "Invites appear here as website leads come in, once invites are turned on." : "Try another filter or search."}</Empty></div> : (
          <table className="w-full text-sm">
            <thead className="bg-hover/60 text-left text-xs text-muted"><tr><th className="px-4 py-2">Lead</th><th className="pr-4">Invite</th><th className="pr-4">Opened</th><th className="pr-4">Clicked</th><th className="pr-4">Discovery call</th><th className="pr-4">Host</th></tr></thead>
            <tbody>{rows.map((r) => {
              const lead = leads.get(r.leadId);
              const b = r.bookings[0];
              return (
                <tr key={r.id} className="border-t border-border hover:bg-hover/50 align-top">
                  <td className="px-4 py-2.5"><Link className="font-medium hover:underline" href={`/leads/${r.leadId}`}>{lead?.name ?? r.email}</Link><span className="block text-xs text-muted">{[lead?.company, r.email].filter(Boolean).join(" · ")}</span>{r.backfill && <span className="block text-xs text-muted">past lead</span>}</td>
                  <td className="pr-4 py-2.5">{r.sentAt ? when(r.sentAt) : <Badge tone={r.status === "QUEUED" ? "warning" : "neutral"}>{STATUS_LABEL[r.status].toLowerCase()}</Badge>}{r.nudgesSent > 0 && <span className="block text-xs text-muted">{r.nudgesSent} reminder{r.nudgesSent === 1 ? "" : "s"} sent</span>}{r.stopReason && <span className="block text-xs text-muted">{STOP_LABEL[r.stopReason]}</span>}</td>
                  <td className="pr-4 py-2.5">{r.firstOpenedAt ? <><Badge tone="success">{r.openCount} time{r.openCount === 1 ? "" : "s"}</Badge><span className="block text-xs text-muted">first {when(r.firstOpenedAt)}</span></> : r.sentAt ? <span className="text-muted">not yet</span> : null}</td>
                  <td className="pr-4 py-2.5">{r.firstClickedAt ? <><Badge tone="primary">clicked</Badge><span className="block text-xs text-muted">{when(r.firstClickedAt)}</span></> : r.sentAt ? <span className="text-muted">not yet</span> : null}</td>
                  <td className="pr-4 py-2.5">{b ? <><Badge tone={b.status === "BOOKED" ? "primary" : b.status === "ATTENDED" ? "success" : b.status === "NO_SHOW" ? "danger" : "neutral"}>{BOOKING_LABEL[b.status].toLowerCase()}</Badge><span className="block text-xs text-muted">{when(b.startsAt)}, {b.durationMin} min</span></> : <span className="text-muted">none</span>}</td>
                  <td className="pr-4 py-2.5">{b ? hosts.get(b.hostId) ?? "" : ""}</td>
                </tr>
              );
            })}</tbody>
          </table>
        )}
        <Pager page={pg.page} size={pg.size} total={total} href={(n) => href({ page: String(n) })} />
      </section>
      <p className="text-xs text-muted">Times are in the company time zone ({cal.timezone}). &quot;Opened&quot; comes from an image in the email; some mail apps (Apple Mail) load images by themselves, so treat it as a hint. Clicks and bookings are the reliable signals.</p>
    </div>
  );
}
