"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import type { WeekDay, WeekTask } from "@/lib/my-week";
import { toast } from "@/lib/toast";
import { planMyTaskAction } from "./actions";

const weekday = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" });
const dayNum = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
const h = (n: number) => `${n % 1 === 0 ? n : n.toFixed(1)} h`;
const TRAY = "tray";

type Day = Omit<WeekDay, "tasks">;
type Drag = { id: string; x: number; y: number; w: number; target: string | null; index: number };

function tone(planned: number, capacity: number) {
  if (capacity <= 0) return planned > 0 ? "over" : "off";
  const r = planned / capacity;
  return r > 1 ? "over" : r >= 0.85 ? "full" : "ok";
}

// My week: drag a card between days and within a day (mouse, or press and hold on a phone), or use the "Plan for" menu on
// each card. The move shows at once; if the server refuses it, the card goes back and a toast says why.
export default function WeekBoard({ days, initial, tray: initialTray, trayTotal, today }: { days: Day[]; initial: Record<string, WeekTask[]>; tray: WeekTask[]; trayTotal: number; today: string }) {
  const [cols, setCols] = useState<Record<string, WeekTask[]>>(() => ({ ...initial, [TRAY]: initialTray }));
  const [drag, setDrag] = useState<Drag | null>(null);
  const [, start] = useTransition();
  const press = useRef<{ id: string; x: number; y: number; timer: number | null; touch: boolean; started: boolean; w: number } | null>(null);
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;
  const placeRef = useRef<(id: string, target: string, index: number) => void>(() => {});
  const hidden = days.filter((d) => !d.today && !d.working && !d.holiday && (cols[d.date]?.length ?? 0) === 0).map((d) => d.date);
  const shown = days.filter((d) => !hidden.includes(d.date));

  const find = (id: string) => Object.entries(cols).find(([, list]) => list.some((t) => t.id === id));

  function place(id: string, target: string, index: number) {
    const from = find(id);
    if (!from) return;
    const [fromKey, fromList] = from;
    const task = fromList.find((t) => t.id === id)!;
    if (task.status === "DONE") { toast("This task is done.", "error"); return; }
    const before = cols;
    const without = { ...cols, [fromKey]: fromList.filter((t) => t.id !== id) };
    const dest = [...(without[target] ?? [])];
    const at = Math.max(0, Math.min(dest.length, index));
    const date = target === TRAY ? null : target;
    dest.splice(at, 0, { ...task, planned: date, carried: false, afterDue: Boolean(date && task.due && date > task.due && task.status !== "DONE") });
    const next = { ...without, [target]: dest };
    if (fromKey === target && fromList.findIndex((t) => t.id === id) === at) return;
    setCols(next);
    // the server counts the position among planned tasks of that day, which is the same list here
    start(async () => {
      const r = await planMyTaskAction(id, date, target === TRAY ? undefined : at);
      if (!r.ok) { setCols(before); toast(r.error, "error"); return; }
      toast(date ? `Planned for ${weekday(date)} ${dayNum(date)}` : "Moved to To plan");
    });
  }

  placeRef.current = place;

  // where the pointer is: a column, and the position among its cards
  function locate(x: number, y: number): { target: string | null; index: number } {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-plan-col]");
    if (!el) return { target: null, index: 0 };
    const target = el.dataset.planCol!;
    const cards = [...el.querySelectorAll<HTMLElement>("[data-plan-card]")].filter((c) => c.dataset.planCard !== dragRef.current?.id);
    let index = cards.length;
    for (let i = 0; i < cards.length; i++) {
      const r = cards[i].getBoundingClientRect();
      if (y < r.top + r.height / 2) { index = i; break; }
    }
    return { target, index };
  }

  useEffect(() => {
    // while dragging on a phone, stop the page from scrolling under the finger
    const stop = (e: TouchEvent) => { if (dragRef.current) e.preventDefault(); };
    document.addEventListener("touchmove", stop, { passive: false });
    return () => document.removeEventListener("touchmove", stop);
  }, []);

  function begin(x: number, y: number) {
    const p = press.current;
    if (!p) return;
    p.started = true;
    if (navigator.vibrate && p.touch) navigator.vibrate(15);
    setDrag({ id: p.id, x, y, w: p.w, ...locate(x, y) });
  }

  // Window listeners, not the card's own: the card leaves its column while it is dragged.
  function onPointerDown(e: React.PointerEvent<HTMLElement>, t: WeekTask) {
    if (e.button !== 0 || t.status === "DONE") return;
    if ((e.target as HTMLElement).closest("a,select,button")) return;
    const touch = e.pointerType !== "mouse";
    const w = (e.currentTarget as HTMLElement).getBoundingClientRect().width;
    press.current = { id: t.id, x: e.clientX, y: e.clientY, timer: null, touch, started: false, w };
    if (touch) press.current.timer = window.setTimeout(() => begin(press.current!.x, press.current!.y), 350);
    const move = (ev: PointerEvent) => {
      const p = press.current;
      if (!p) return;
      const moved = Math.hypot(ev.clientX - p.x, ev.clientY - p.y);
      if (!p.started) {
        if (p.touch) { if (moved > 8 && p.timer) { clearTimeout(p.timer); press.current = null; end(); } return; }
        if (moved > 6) begin(ev.clientX, ev.clientY);
        return;
      }
      setDrag((d) => (d ? { ...d, x: ev.clientX, y: ev.clientY, ...locate(ev.clientX, ev.clientY) } : d));
    };
    const up = () => {
      const p = press.current;
      press.current = null;
      if (p?.timer) clearTimeout(p.timer);
      end();
      const d = dragRef.current;
      setDrag(null);
      if (d && d.target) placeRef.current(d.id, d.target, d.index);
    };
    const end = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  const card = (t: WeekTask, col: string) => {
    const done = t.status === "DONE";
    return (
      <article key={t.id} data-plan-card={t.id}
        onPointerDown={(e) => onPointerDown(e, t)}
        className={`group relative rounded-xl border border-border bg-surface p-2.5 text-sm shadow-sm transition-opacity ${done ? "opacity-60" : "cursor-grab select-none"}`}
        style={{ borderLeft: `3px solid ${t.project.color}` }}>
        <p className="flex items-center gap-1 truncate text-xs text-muted"><span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: t.project.color }} />{t.project.name}</p>
        <p className={`mt-0.5 font-medium leading-snug ${done ? "line-through" : ""}`}><Link href={t.href} className="hover:underline">{t.title}</Link></p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
          {t.hours !== null && <span className="rounded-full bg-hover px-1.5 py-0.5 tabular-nums text-muted">{h(t.hours)}</span>}
          {t.status === "IN_PROGRESS" && <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-primary">In progress</span>}
          {t.status === "REVIEW" && <span className="rounded-full bg-hover px-1.5 py-0.5 text-muted">In review</span>}
          {t.due && !done && (
            <span className={`rounded-full px-1.5 py-0.5 ${t.dueLate || t.afterDue ? "bg-warning/15 font-medium text-warning" : "bg-hover text-muted"}`}
              title={t.afterDue ? "Planned after its due date" : undefined}>
              {t.dueLate ? "Overdue" : "Due"} {t.due === today ? "today" : `${weekday(t.due)} ${dayNum(t.due)}`}{t.afterDue && !t.dueLate ? " · after due" : ""}
            </span>
          )}
          {t.carried && col === TRAY && <span className="rounded-full bg-warning/15 px-1.5 py-0.5 text-warning">From {weekday(t.planned!)} {dayNum(t.planned!)}</span>}
        </div>
        {!done && (
          <label className="mt-1.5 flex items-center gap-1 text-xs text-muted">
            <span className="sr-only">Plan {t.title} for</span>
            <select aria-label={`Plan ${t.title} for`} value={col} onChange={(e) => place(t.id, e.target.value, (cols[e.target.value] ?? []).length)}
              className="w-full rounded-md border border-transparent bg-transparent px-1 py-0.5 text-xs text-muted hover:border-border focus:border-border">
              <option value={TRAY}>Not planned</option>
              {days.map((d) => <option key={d.date} value={d.date}>{weekday(d.date)} {Number(d.date.slice(8))}{d.date === today ? " (today)" : ""}</option>)}
            </select>
          </label>
        )}
      </article>
    );
  };

  const marker = (col: string, i: number) => drag?.target === col && drag.index === i ? <div key={`m${i}`} aria-hidden className="h-0.5 rounded-full bg-primary" /> : null;
  const list = (col: string) => {
    const visible = (cols[col] ?? []).filter((t) => t.id !== drag?.id);
    return (
      <div className="space-y-2">
        {visible.map((t, i) => [marker(col, i), card(t, col)])}
        {marker(col, visible.length)}
      </div>
    );
  };
  const draggedTask = drag ? Object.values(cols).flat().find((t) => t.id === drag.id) : null;
  const trayCount = trayTotal - initialTray.length + (cols[TRAY]?.length ?? 0);

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      <section data-plan-col={TRAY} aria-label="To plan" className={`task-col shrink-0 rounded-2xl p-2 lg:sticky lg:top-4 lg:w-64 ${drag?.target === TRAY ? "ring-2 ring-primary/40" : ""}`} style={{ "--col": "var(--tint-slate)" } as React.CSSProperties}>
        <h2 className="px-1 pb-1 text-sm font-semibold">To plan <span className="font-normal text-muted">· {trayCount}</span></h2>
        <p className="px-1 pb-2 text-xs text-muted">Your open tasks with no day yet, nearest due date first. Drag one onto a day.</p>
        {(cols[TRAY]?.length ?? 0) === 0 && !drag ? <p className="px-1 py-3 text-xs text-muted">Everything is planned.</p> : <div className="max-h-[70vh] overflow-y-auto">{list(TRAY)}</div>}
        {trayTotal > initialTray.length && <p className="px-1 pt-2 text-xs text-muted">Showing the first {initialTray.length}. Plan some to see the rest.</p>}
      </section>
      <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2 xl:grid-cols-[repeat(var(--n),minmax(0,1fr))]" style={{ "--n": shown.length } as React.CSSProperties}>
        {shown.map((d) => {
          const tasks = cols[d.date] ?? [];
          const planned = Math.round(tasks.reduce((n, t) => n + (t.hours ?? 0), 0) * 10) / 10;
          const tn = tone(planned, d.capacityHours);
          const pct = d.capacityHours > 0 ? Math.min(100, (planned / d.capacityHours) * 100) : planned > 0 ? 100 : 0;
          return (
            <section key={d.date} data-plan-col={d.date} aria-label={`${weekday(d.date)} ${dayNum(d.date)}`}
              className={`task-col min-h-24 rounded-2xl p-2 xl:min-h-40 ${d.today ? "ring-2 ring-primary/50" : ""} ${drag?.target === d.date ? "ring-2 ring-primary/40" : ""} ${d.past && !d.today ? "opacity-80" : ""}`}
              style={{ "--col": d.working || d.today ? "var(--tint-blue)" : "var(--tint-slate)" } as React.CSSProperties}>
              <header className="px-1 pb-2">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-sm font-semibold">{weekday(d.date)} <span className="font-normal text-muted">{dayNum(d.date)}</span></h2>
                  {d.today && <span className="rounded-full bg-primary px-1.5 text-xs font-medium text-white">Today</span>}
                </div>
                {d.holiday ? <p className="text-xs text-muted">{d.holiday}</p> : d.away ? <p className="text-xs text-muted">On leave</p> : !d.working ? <p className="text-xs text-muted">Day off</p> : null}
                {(d.capacityHours > 0 || planned > 0) && (
                  <div className="mt-1.5" title={`${h(planned)} planned of ${h(d.capacityHours)} you can work`}>
                    <div className="h-1.5 overflow-hidden rounded-full bg-border/60" role="progressbar" aria-label="Hours planned" aria-valuemin={0} aria-valuemax={d.capacityHours} aria-valuenow={planned}>
                      <div className={`h-full rounded-full ${tn === "over" ? "bg-warning" : tn === "full" ? "bg-warning/70" : "bg-success"}`} style={{ width: `${pct}%` }} />
                    </div>
                    <p className={`mt-0.5 text-xs tabular-nums ${tn === "over" ? "font-medium text-warning" : "text-muted"}`}>{h(planned)} of {h(d.capacityHours)}{tn === "over" ? " · too much" : ""}</p>
                  </div>
                )}
              </header>
              {list(d.date)}
              {tasks.length === 0 && !drag && <p className="px-1 py-2 text-xs text-muted">Nothing planned.</p>}
            </section>
          );
        })}
      </div>
      {drag && draggedTask && (
        <div aria-hidden className="pointer-events-none fixed z-50 rotate-2 rounded-xl border border-primary/40 bg-surface p-2.5 text-sm font-medium shadow-lg" style={{ left: drag.x - 20, top: drag.y - 16, width: Math.min(drag.w, 260) }}>
          {draggedTask.title}
        </div>
      )}
    </div>
  );
}
