import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { dateInZone } from "@/lib/hr-rules";
import { getWorkingContext } from "@/lib/working-calendar";
import { addDays } from "@/lib/workload";
import { loadMyWeek, loadTeamWeek, loadTone, teamScope, weekOf } from "@/lib/my-week";
import { Chips, PageHeader, Stat } from "@/components/ui";
import WeekBoard from "./WeekBoard";

export const dynamic = "force-dynamic";

const dayMonth = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
const weekday = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" });
const h = (n: number) => `${n % 1 === 0 ? n : n.toFixed(1)} h`;

// My week (Friendliness Phase 4): the person's own tasks by the day they plan to do them, with a side list of unplanned work.
// Only their own tasks are read. Managers also get "Team": hours per person per day, read-only (teamScope decides who).
export default async function MyWeekPage({ searchParams }: { searchParams: Promise<{ week?: string; show?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const profile = await db.companyProfile.findFirst({ where: { organizationId: user.organizationId, isDefault: true }, select: { timezone: true } });
  const today = dateInZone(new Date(), profile?.timezone ?? "UTC");
  const week = weekOf(sp.week, today);
  const end = addDays(week, 6);
  const [work, scope] = await Promise.all([getWorkingContext(db, user.organizationId, week, end), teamScope(db, user)]);
  const team = sp.show === "team" && scope !== null;
  const thisWeek = weekOf(undefined, today);
  const href = (w: string, show = team ? "team" : undefined) => {
    const q = new URLSearchParams();
    if (w !== thisWeek) q.set("week", w);
    if (show) q.set("show", show);
    const s = q.toString();
    return `/me/week${s ? `?${s}` : ""}`;
  };
  const nav = (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <Link className="btn-ghost" href={href(addDays(week, -7))} aria-label="Previous week">←</Link>
      <span className="font-medium">{dayMonth(week)} to {dayMonth(end)}</span>
      <Link className="btn-ghost" href={href(addDays(week, 7))} aria-label="Next week">→</Link>
      {week !== thisWeek && <Link className="btn-ghost" href={href(thisWeek)}>This week</Link>}
    </div>
  );
  const tabs = scope ? <Chips current={team ? "team" : "mine"} items={[{ key: "mine", label: "My week", href: href(week, undefined) }, { key: "team", label: "Team", href: href(week, "team") }]} /> : null;

  if (team) {
    const tw = await loadTeamWeek(db, { scope: scope!, organizationId: user.organizationId, today, week, calendar: work.calendar, holidays: work.holidays });
    const free = tw.people.filter((p) => p.capacityHours > 0 && p.plannedHours < p.capacityHours * 0.5).length;
    const over = tw.people.filter((p) => p.days.some((d) => loadTone(d.plannedHours, d.capacityHours) === "over")).length;
    return (
      <div className="space-y-5">
        <PageHeader title="My week" subtitle="Who has room this week. Each task counts on the day its person planned it, or on its due day until they do." actions={nav} tabs={tabs} />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <Stat label="People" value={tw.people.length} hint="on the teams of your projects" />
          <Stat label="With room" value={free} hint="less than half their week planned" />
          <Stat label="Too much on a day" value={over} hint="more hours than they can work" />
        </div>
        {tw.people.length === 0 ? (
          <p className="card text-sm text-muted">Nobody is on the team of an open project you run yet.</p>
        ) : (
          <div className="card !p-0 overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr>
                  <th className="px-4 py-2 text-left">Person</th>
                  {tw.days.map((d) => <th key={d.date} className={`px-2 py-2 text-left ${d.today ? "text-primary" : ""}`}>{weekday(d.date)} {dayMonth(d.date)}</th>)}
                  <th className="px-4 py-2 text-right">Week</th>
                </tr>
              </thead>
              <tbody>
                {tw.people.map((p) => (
                  <tr key={p.userId} className="border-t border-border">
                    <td className="px-4 py-2 font-medium">{p.name}</td>
                    {p.days.map((d) => {
                      const t = loadTone(d.plannedHours, d.capacityHours);
                      return (
                        <td key={d.date} className="px-2 py-2 align-top">
                          {d.away ? <span className="text-xs text-muted">On leave</span> : t === "off" ? <span className="text-xs text-muted">·</span> : (
                            <div title={`${d.tasks} task${d.tasks === 1 ? "" : "s"}${d.unestimated ? `, ${d.unestimated} without hours` : ""}`}>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-border/60" role="progressbar" aria-label={`${p.name}, ${weekday(d.date)}`} aria-valuemin={0} aria-valuemax={d.capacityHours} aria-valuenow={d.plannedHours}>
                                <div className={`h-full rounded-full ${t === "over" ? "bg-warning" : t === "full" ? "bg-warning/70" : "bg-success"}`} style={{ width: `${d.capacityHours > 0 ? Math.min(100, (d.plannedHours / d.capacityHours) * 100) : 100}%` }} />
                              </div>
                              <span className={`text-xs tabular-nums ${t === "over" ? "font-medium text-warning" : "text-muted"}`}>{h(d.plannedHours)}{d.tasks ? ` · ${d.tasks}` : ""}{t === "over" ? " · too much" : t === "free" ? " · free" : ""}</span>
                            </div>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-4 py-2 text-right tabular-nums text-muted">{h(p.plannedHours)} of {h(p.capacityHours)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-muted">Hours come from task estimates; tasks without hours count as tasks only. To move work between people or change due dates, use <Link className="underline" href="/projects?view=planner">Projects → Planner</Link>.</p>
      </div>
    );
  }

  const w = await loadMyWeek(db, { organizationId: user.organizationId, userId: user.id, today, week, calendar: work.calendar, holidays: work.holidays });
  const initial = Object.fromEntries(w.days.map((d) => [d.date, d.tasks]));
  const days = w.days.map(({ tasks: _t, ...d }) => d); // eslint-disable-line @typescript-eslint/no-unused-vars
  const planned = w.days.reduce((n, d) => n + d.tasks.filter((t) => t.status !== "DONE").length, 0);
  const done = w.days.reduce((n, d) => n + d.tasks.filter((t) => t.status === "DONE").length, 0);
  return (
    <div className="space-y-5">
      <PageHeader title="My week" subtitle="Plan which day you will work on each task. Due dates stay as your manager set them." actions={nav} tabs={tabs} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Planned" value={planned} hint={`${h(w.plannedHours)} of ${h(w.capacityHours)} you can work`} />
        <Stat label="To plan" value={w.trayTotal} hint={w.trayTotal ? "drag them onto a day" : "all planned"} />
        <Stat label="Done this week" value={done} hint="from your plan" />
        <Stat label="Overdue" value={w.days.flatMap((d) => d.tasks).concat(w.tray).filter((t) => t.dueLate).length} hint="past their due date" href="/me/tasks?range=all" />
      </div>
      <WeekBoard key={week} days={days} initial={initial} tray={w.tray} trayTotal={w.trayTotal} today={today} />
      <p className="text-xs text-muted">Drag a card to a day, or press and hold on a phone. The menu on each card does the same with a keyboard. Only you see and change your plan; your manager sees your hours per day.</p>
    </div>
  );
}
