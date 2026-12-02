// The Sales and Field sections of the mobile app (0.5.0). Every list uses the website's own scope rules: an agent sees the leads
// assigned to or created by them, a manager (crm.view_all) sees all. Writes go through the owning services (lead-actions, crm,
// field-visits, demo-bookings) so the phone follows exactly the rules of the website. Callers check the section permission.
import type { PrismaClient } from "@prisma/client";
import { ACTIVITY_KINDS, CALL_OUTCOMES, METRIC_LABEL, METRICS, countFor, salesDashboard, type Metric } from "./crm";
import { canScheduleDemos, demoQueue, trainers } from "./demo-bookings";
import { fieldHome, zoneOffsetMinutes, VISIT_OUTCOME_LABEL, VISIT_OUTCOMES } from "./field-visits";
import { fieldReport } from "./field-reports";
import { leadScope } from "./lead-scope";

type Db = PrismaClient;
export type SalesCaller = { id: string; name: string; organizationId: string; permissions: ReadonlySet<string> };

const PAGE = 30;

// Start and end of the caller's working day in the company's time zone
export function dayBounds(zone: string, now = new Date()) {
  const off = zoneOffsetMinutes(zone, now);
  const local = new Date(now.getTime() + off * 60_000);
  const start = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - off * 60_000);
  return { start, end: new Date(start.getTime() + 86_400_000 - 1), off };
}

const leadRow = { id: true, number: true, name: true, company: true, phone: true, email: true, nextFollowUp: true, lastContactAt: true, priority: true, stage: { select: { id: true, name: true, isWon: true, isLost: true } } } as const;
const open = { clientId: null, stage: { isWon: false, isLost: false } } as const;

// The Sales home: follow-ups due today or overdue, the day's goal against the targets the manager set, and for managers the team's day.
export async function salesToday(db: Db, u: SalesCaller, zone: string, now = new Date()) {
  const { start, end } = dayBounds(zone, now);
  const org = u.organizationId;
  const manager = u.permissions.has("crm.view_all");
  const [followUps, counts, targets, team, demos] = await Promise.all([
    db.lead.findMany({ where: { ...leadScope(u), ...open, assignedToId: u.id, nextFollowUp: { lte: end } }, orderBy: { nextFollowUp: "asc" }, take: 50, select: leadRow }),
    countFor(db, org, start, end).then((m) => m.get(u.id)),
    db.salesTarget.findMany({ where: { organizationId: org, userId: u.id } }),
    manager ? salesDashboard(db, { organizationId: org, userIds: null, now }) : Promise.resolve(null),
    canScheduleDemos(u) ? db.demoBooking.count({ where: { organizationId: org, status: "REQUESTED" } }) : Promise.resolve(null),
  ]);
  const goal = METRICS.map((m: Metric) => ({ metric: m, label: METRIC_LABEL[m], done: counts?.[m] ?? 0, target: targets.find((t) => t.metric === m)?.daily ?? null }))
    .filter((g) => g.target !== null || g.done > 0);
  return {
    followUps: followUps.map((l) => ({ ...l, overdue: !!l.nextFollowUp && l.nextFollowUp < start })),
    goal,
    team: team?.filter((r) => r.today.CALLS + r.today.EMAILS + r.today.MEETINGS + r.month.CONVERSIONS + r.overdueFollowUps > 0 || r.pipeline.length > 0).map((r) => ({
      userId: r.userId, name: r.name, calls: r.today.CALLS, connected: r.today.CONNECTED_CALLS + r.today.connectedPending, meetings: r.today.MEETINGS,
      conversionsThisMonth: r.month.CONVERSIONS, overdueFollowUps: r.overdueFollowUps, openLeads: r.pipeline.reduce((s, p) => s + p.count, 0),
    })) ?? null,
    demosWaiting: demos,
  };
}

// The caller's leads (managers: everyone's): open ones by default (closed: true adds Closed Won and lost stages, as the website's
// "All"), soonest follow-up first, then newest first like the website, with a search on name, company, phone or email.
export async function salesLeads(db: Db, u: SalesCaller, f: { q?: string; page?: number; closed?: boolean }) {
  const q = (f.q ?? "").trim().slice(0, 80);
  const digits = q.replace(/\D/g, "");
  const where = {
    ...leadScope(u),
    ...(f.closed ? {} : open),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" as const } }, { company: { contains: q, mode: "insensitive" as const } }, { email: { contains: q, mode: "insensitive" as const } }, ...(digits.length >= 4 ? [{ phone: { contains: digits.slice(-9) } }] : [])] } : {}),
  };
  const page = Math.max(1, Math.floor(f.page ?? 1));
  const [total, rows] = await Promise.all([
    db.lead.count({ where }),
    db.lead.findMany({ where, orderBy: [{ nextFollowUp: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * PAGE, take: PAGE, select: { ...leadRow, assignedToId: true } }),
  ]);
  const owners = new Map((await db.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.assignedToId).filter(Boolean) as string[])] } }, select: { id: true, name: true } })).map((x) => [x.id, x.name]));
  return { page, size: PAGE, total, rows: rows.map(({ assignedToId, ...r }) => ({ ...r, owner: assignedToId ? owners.get(assignedToId) ?? null : null, mine: assignedToId === u.id })) };
}

// One lead: details, stages to move to, the last activities, and whether Closed Won is waiting for approval.
export async function salesLead(db: Db, u: SalesCaller, id: string) {
  const lead = await db.lead.findFirst({ where: { id, ...leadScope(u) }, select: { ...leadRow, city: true, country: true, source: true, serviceInterest: true, dealValue: true, currency: true, assignedToId: true, clientId: true, createdAt: true } });
  if (!lead) return null;
  const [stages, activities, pending, owner] = await Promise.all([
    db.pipelineStage.findMany({ where: { organizationId: u.organizationId }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true, isWon: true, isLost: true } }),
    db.leadActivity.findMany({ where: { leadId: lead.id }, orderBy: { createdAt: "desc" }, take: 15, select: { id: true, kind: true, outcome: true, body: true, createdAt: true, actorId: true } }),
    db.leadConversionRequest.findFirst({ where: { leadId: lead.id, status: "PENDING" }, select: { id: true } }),
    lead.assignedToId ? db.user.findUnique({ where: { id: lead.assignedToId }, select: { name: true } }) : null,
  ]);
  const actors = new Map((await db.user.findMany({ where: { id: { in: [...new Set(activities.map((a) => a.actorId).filter(Boolean) as string[])] } }, select: { id: true, name: true } })).map((x) => [x.id, x.name]));
  const { assignedToId, dealValue, ...rest } = lead;
  return {
    lead: { ...rest, dealValue: dealValue?.toString() ?? null, owner: owner?.name ?? null, mine: assignedToId === u.id },
    stages, waitingForWon: !!pending,
    activities: activities.map(({ actorId, ...a }) => ({ ...a, by: actorId ? actors.get(actorId) ?? null : null })),
    kinds: ACTIVITY_KINDS, callOutcomes: CALL_OUTCOMES,
  };
}

// Demo requests waiting to be booked, for the onboarding team (prospector.schedule_demo)
export async function demosWaiting(db: Db, u: SalesCaller, tab: "requested" | "scheduled" = "requested") {
  const [q, people] = await Promise.all([demoQueue(db, u, { tab }), trainers(db, u.organizationId)]);
  return {
    tab, total: q.total, counts: q.counts, trainers: people,
    rows: q.rows.map((r) => ({
      id: r.id, status: r.status, mode: r.mode, requestedAt: r.requestedAt, scheduledAt: r.scheduledAt, requestedBy: r.requestedByName, trainer: r.trainerName, product: r.product?.name ?? null,
      business: { name: r.prospect.name, contact: r.prospect.contactName, phone: r.prospect.phone, address: r.prospect.address, city: r.prospect.city }, leadId: r.prospect.leadId,
    })),
  };
}

// The Field section: an agent's day (target, count, places to go back to, today's visits), and for managers every agent's day.
export async function fieldToday(db: Db, u: SalesCaller, zone: string, now = new Date()) {
  const tz = zoneOffsetMinutes(zone, now);
  const mine = u.permissions.has("field.capture") ? await fieldHome(db, u, { now, tzOffsetMinutes: tz }) : null;
  let team: { agentId: string; agentName: string; visits: number; target: number; interested: number; demosRequested: number; noLocation: number }[] | null = null;
  if (u.permissions.has("field.review")) {
    const day = new Date(now.getTime() + tz * 60_000).toISOString().slice(0, 10);
    const r = await fieldReport(db, u, { from: day, to: day, tzOffsetMinutes: tz, now });
    team = r.agents.map((t) => ({ agentId: t.agentId, agentName: t.agentName, visits: t.visits, target: t.target, interested: t.interested, demosRequested: t.demosRequested, noLocation: t.noLocation }));
  }
  return {
    outcomes: VISIT_OUTCOMES.map((o) => ({ value: o, label: VISIT_OUTCOME_LABEL[o] })),
    mine: mine && {
      product: mine.profile.productName, businessLabel: mine.profile.businessLabel, target: mine.profile.dailyVisitTarget, done: mine.today.count,
      revisits: mine.revisits.slice(0, 30).map((p) => ({ id: p.id, name: p.name, phone: p.phone, address: p.address, lastVisitAt: p.lastVisitAt, lastOutcome: p.lastOutcome })),
      visits: mine.visits.map((v) => ({ id: v.id, at: v.visitedAt, outcome: v.outcome, business: v.prospect.name, photos: v.photos, needsDetails: v.needsDetails, located: v.locationSource !== "NONE" })),
      demos: mine.demos.map((d) => ({ id: d.id, status: d.status, business: d.prospect.name, scheduledAt: d.scheduledAt })),
    },
    team,
  };
}
