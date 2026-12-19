"use client";

import Link from "next/link";
import Avatar from "@/components/ui/Avatar";
import { useEffect, useState, useTransition, type CSSProperties } from "react";
import { handTaskAction, moveTask, quickAddTaskAction, reorderTasksAction } from "../actions";
import { STATUS_LABEL, TASK_STATUSES } from "@/lib/project-rules";
import { toast } from "@/lib/toast";
import type { Label } from "@/lib/task-labels";
import LabelChip from "../LabelChip";
import TaskCountdown from "@/components/ui/TaskCountdown";
import WaitClock from "@/components/ui/WaitClock";
import type { DeadlineView } from "@/lib/task-deadline";

// A pale wash per status column (Phase 3): grey to do, blue in progress, violet in review, green done.
const STATUS_TINT: Record<string, string> = { TODO: "var(--tint-slate)", IN_PROGRESS: "var(--tint-blue)", REVIEW: "var(--tint-violet)", DONE: "var(--tint-green)" };

type T = {
  id: string; title: string; status: string; priority: string; assignee: string | null; assigneeId: string | null;
  due: string | null; overdue: boolean; subDone: number; subTotal: number; checkDone: number; checkTotal: number; waitingFor: string[]; recurrence: string | null; href: string; labelIds: string[];
  deadline: DeadlineView | null;
  openIssues: number; waitingSince: string | null; revisions: number; // issues reported, waiting for the manager since, times sent back
};

export type TeamMember = { id: string; name: string; role: string | null };

export default function TaskBoard({ tasks: initial, canMove, userId, isManager, labels = [], reviewLimit = 5, team = [], quickAddProjectId = null, reorderProjectId = null, mode = "board" }: { reorderProjectId?: string | null; tasks: T[]; canMove: boolean; userId: string; isManager: boolean; labels?: Label[]; reviewLimit?: number; team?: TeamMember[]; quickAddProjectId?: string | null; mode?: "board" | "list" }) {
  const [tasks, setTasks] = useState(initial);
  // Columns by status (drag to move), or by label (a task with two labels shows in both; status still changes from the card)
  const [groupBy, setGroupBy] = useState<"status" | "label">("status");
  const labelOf = new Map(labels.map((l) => [l.id, l]));
  const used = labels.filter((l) => tasks.some((t) => t.labelIds.includes(l.id)));
  const [dragId, setDragId] = useState<string | null>(null);
  const [, start] = useTransition();
  const mayMove = (t: T) => canMove && (isManager || t.assigneeId === userId);

  function move(id: string, status: string) {
    const prev = tasks;
    const t = tasks.find((x) => x.id === id);
    if (!t || t.id.startsWith("new-") || t.status === status || !mayMove(t)) return;
    setTasks(tasks.map((x) => (x.id === id ? { ...x, status, overdue: status !== "DONE" && x.overdue } : x)));
    start(async () => {
      const r = await moveTask(id, status);
      if (!r.ok) { setTasks(prev); toast(r.error, "error"); } else toast(`${t.title} moved to ${STATUS_LABEL[status as keyof typeof STATUS_LABEL] ?? status}`);
    });
  }

  // Order inside a column (Phase 4): the manager drops a card on another card of the same column. On another column's card
  // it is a status move, as before.
  const [overId, setOverId] = useState<string | null>(null);
  function reorder(id: string, targetId: string) {
    setOverId(null);
    const a = tasks.find((x) => x.id === id), b = tasks.find((x) => x.id === targetId);
    if (!a || !b || a.id === b.id) return;
    if (a.status !== b.status) { move(id, b.status); return; }
    if (!reorderProjectId) return;
    const column = tasks.filter((x) => x.status === a.status);
    if (column.some((x) => x.id.startsWith("new-"))) return;
    const from = column.findIndex((x) => x.id === id), to = column.findIndex((x) => x.id === targetId);
    const next = column.filter((x) => x.id !== id);
    next.splice(next.findIndex((x) => x.id === targetId) + (from < to ? 1 : 0), 0, a);
    let k = 0;
    const prev = tasks;
    setTasks(tasks.map((x) => (x.status === a.status ? next[k++] : x)));
    start(async () => {
      const res = await reorderTasksAction(reorderProjectId, a.status, next.map((x) => x.id));
      if (!res.ok) { setTasks(prev); toast(res.error, "error"); } else toast("Order saved");
    });
  }

  // "Hand to": the manager passes an open task to a team member (designer, editor, ads expert) without opening it
  const mayHand = (t: T) => canMove && isManager && t.status !== "DONE" && team.length > 0;
  function hand(id: string, toId: string) {
    const prev = tasks;
    const t = tasks.find((x) => x.id === id);
    const to = team.find((m) => m.id === toId);
    if (!t || t.id.startsWith("new-") || !to || t.assigneeId === toId || !mayHand(t)) return;
    setTasks(tasks.map((x) => (x.id === id ? { ...x, assignee: to.name, assigneeId: to.id } : x)));
    start(async () => {
      const r = await handTaskAction(id, toId);
      if (!r.ok) { setTasks(prev); toast(r.error, "error"); } else toast(`${t.title} handed to ${r.toName}`);
    });
  }

  // Quick add: a title at the foot of To do or In progress; the panel stays open for the next one
  // The page refreshes after each add and the board remounts, so the open column is kept for this browser tab
  const [adding, setAddingState] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const qaKey = `hifi_quick_add:${quickAddProjectId ?? ""}`;
  function setAdding(v: string | null) {
    setAddingState(v);
    try { if (v) sessionStorage.setItem(qaKey, v); else sessionStorage.removeItem(qaKey); } catch { /* private mode */ }
  }
  useEffect(() => {
    if (!quickAddProjectId) return;
    let open: string | null = null;
    try { open = sessionStorage.getItem(qaKey); } catch { /* private mode */ }
    if (open === "TODO" || open === "IN_PROGRESS") setAddingState(open);
  }, [qaKey, quickAddProjectId]);
  function quickAdd(status: string) {
    const title = draft.trim();
    if (!quickAddProjectId || title.length < 2) { if (title) toast("Give the task a title of at least 2 characters.", "error"); return; }
    const tempId = `new-${Date.now()}`;
    const temp: T = { id: tempId, title, status, priority: "MEDIUM", assignee: null, assigneeId: null, due: null, overdue: false, subDone: 0, subTotal: 0, checkDone: 0, checkTotal: 0, waitingFor: [], recurrence: null, href: "#", labelIds: [], deadline: null, openIssues: 0, waitingSince: null, revisions: 0 };
    setTasks((cur) => [...cur, temp]);
    setDraft("");
    start(async () => {
      const r = await quickAddTaskAction(quickAddProjectId, title, status);
      if (!r.ok) { setTasks((cur) => cur.filter((x) => x.id !== tempId)); setDraft(title); toast(r.error, "error"); return; }
      setTasks((cur) => cur.map((x) => (x.id === tempId ? { ...x, id: r.id, title: r.title, href: `?task=${r.id}` } : x)));
      toast("Task added");
    });
  }

  // One meta line: who has it, time left, and at most one warning (issues, then revision, then waiting)
  const meta = (t: T) => (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
      <span className="flex min-w-0 items-center gap-1.5">{t.assignee ? <Avatar name={t.assignee} userId={t.assigneeId} size={20} /> : null}<span className="truncate">{t.assignee ?? "Unassigned"}</span></span>
      {t.priority === "HIGH" && <span className="font-medium text-brand">High</span>}
      {/* Moved to Done on this screen: the finish time arrives with the next load */}
      {t.deadline && (t.status !== "DONE" || t.deadline.completedAt) && <TaskCountdown deadline={t.deadline.deadline} from={t.deadline.from} completedAt={t.status === "DONE" ? t.deadline.completedAt : null} title={t.deadline.title} />}
      {t.status === "REVIEW" && t.waitingSince && <WaitClock since={t.waitingSince} limitMinutes={reviewLimit} />}
      {t.openIssues > 0 ? <span className="rounded-full bg-danger px-2 py-0.5 font-medium text-white">{t.openIssues} open issue{t.openIssues === 1 ? "" : "s"}</span>
        : t.revisions > 0 ? <span className="rounded-full border border-danger/30 px-2 py-0.5 font-medium text-danger">Revision {t.revisions}</span>
        : t.waitingFor.length > 0 ? <span className="rounded-full bg-warning/10 px-2 py-0.5 font-medium text-warning" title={`Waiting for: ${t.waitingFor.join(", ")}`}>waiting for {t.waitingFor.length}</span>
        : null}
      {t.subTotal > 0 && <span title="Subtasks done">{t.subDone}/{t.subTotal} subtasks</span>}
      {t.checkTotal > 0 && <span className={t.checkDone === t.checkTotal ? "text-success" : ""} title="Checklist items ticked">✓ {t.checkDone}/{t.checkTotal}</span>}
      {t.recurrence && <span title={`Repeats ${t.recurrence.toLowerCase()}`}>↻ {t.recurrence.toLowerCase()}</span>}
    </div>
  );
  const actions = (t: T) => (mayMove(t) || mayHand(t)) ? (
    <div className="flex gap-1.5">
      {mayMove(t) && (
        <select aria-label={`Status of ${t.title}`} value={t.status} onChange={(e) => move(t.id, e.target.value)} className="input !py-1 !text-xs min-w-0 flex-1">
          {TASK_STATUSES.map((x) => <option key={x} value={x}>{STATUS_LABEL[x]}</option>)}
        </select>
      )}
      {mayHand(t) && (
        <select aria-label={`Hand ${t.title} to`} value="" onChange={(e) => e.target.value && hand(t.id, e.target.value)} className="input !py-1 !text-xs min-w-0 flex-1">
          <option value="">Hand to…</option>
          {team.filter((m) => m.id !== t.assigneeId).map((m) => <option key={m.id} value={m.id}>{m.name}{m.role ? ` · ${m.role}` : ""}</option>)}
        </select>
      )}
    </div>
  ) : null;
  const quickAddForm = (drop: string, title: string) => quickAddProjectId && (drop === "TODO" || drop === "IN_PROGRESS") ? (
    adding === drop ? (
      <form className="mt-2 space-y-1.5" onSubmit={(e) => { e.preventDefault(); quickAdd(drop); }}>
        <label htmlFor={`qa-${drop}`} className="sr-only">New task in {title}</label>
        <input id={`qa-${drop}`} autoFocus value={draft} maxLength={200} onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Escape") { setAdding(null); setDraft(""); } }}
          placeholder="Task title, then Enter" className="input !py-1.5 !text-sm" />
        <div className="flex gap-1.5">
          <button type="submit" className="btn !px-3 !py-1 !text-xs">Add task</button>
          <button type="button" onClick={() => { setAdding(null); setDraft(""); }} className="btn-ghost !px-3 !py-1 !text-xs">Close</button>
        </div>
      </form>
    ) : (
      <button type="button" onClick={() => { setAdding(drop); setDraft(""); }} className="mt-2 w-full rounded-lg px-2 py-1.5 text-left text-sm text-muted hover:bg-hover hover:text-text">+ Add task</button>
    )
  ) : null;
  const labelChips = (t: T) => t.labelIds.some((id) => labelOf.has(id)) ? <p className="flex flex-wrap gap-1">{t.labelIds.map((id) => labelOf.get(id)).filter((l): l is Label => Boolean(l)).map((l) => <LabelChip key={l.id} label={l} />)}</p> : null;

  if (mode === "list") {
    return (
      <div className="space-y-4">
        {TASK_STATUSES.map((st) => {
          const rows = tasks.filter((t) => t.status === st);
          return (
            <section key={st} aria-label={STATUS_LABEL[st]} className="card !p-0">
              <h2 className="border-b border-border px-4 py-2 text-xs font-semibold text-muted">{STATUS_LABEL[st]} · {rows.length}</h2>
              {rows.length === 0 && <p className="px-4 py-3 text-sm text-muted">No tasks here.</p>}
              <ul>
                {rows.map((t) => (
                  <li key={t.id} className="grid gap-2 border-t border-border px-4 py-2.5 first:border-t-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_18rem] md:items-center">
                    <div className="min-w-0 space-y-1"><p className="font-medium"><Link href={t.href} className="hover:underline">{t.title}</Link></p>{labelChips(t)}</div>
                    {meta(t)}
                    <div>{actions(t)}</div>
                  </li>
                ))}
              </ul>
              {quickAddProjectId && (st === "TODO" || st === "IN_PROGRESS") && <div className="border-t border-border px-2 pb-2">{quickAddForm(st, STATUS_LABEL[st])}</div>}
            </section>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {labels.length > 0 && (
        <div className="flex items-center gap-2 text-xs" role="group" aria-label="Board columns">
          <span className="text-muted">Columns:</span>
          {(["status", "label"] as const).map((g) => (
            <button key={g} type="button" aria-pressed={groupBy === g} onClick={() => setGroupBy(g)} className={`rounded-full border px-2.5 py-1 ${groupBy === g ? "border-primary bg-primary/10 font-medium text-primary" : "border-border text-muted hover:bg-hover"}`}>{g === "status" ? "Status" : "Label"}</button>
          ))}
        </div>
      )}
      <div className={`grid gap-3 ${groupBy === "status" ? "md:grid-cols-4" : "md:grid-cols-3 xl:grid-cols-4"}`}>
        {(groupBy === "status"
          ? TASK_STATUSES.map((s) => ({ key: s, title: STATUS_LABEL[s], col: tasks.filter((t) => t.status === s), drop: s as string | null }))
          : [...used.map((l) => ({ key: l.id, title: l.name, col: tasks.filter((t) => t.labelIds.includes(l.id)), drop: null })), { key: "none", title: "No label", col: tasks.filter((t) => !t.labelIds.some((id) => labelOf.has(id))), drop: null }]
        ).map(({ key, title, col, drop }) => {
          return (
            <section key={key} aria-label={title} className="task-col rounded-2xl p-2 min-h-24" style={groupBy === "status" ? ({ "--col": STATUS_TINT[key] } as CSSProperties) : undefined}
              onDragOver={(e) => canMove && drop && e.preventDefault()} onDrop={() => dragId && drop && move(dragId, drop)}>
              <h2 className="flex items-center gap-1.5 px-1 py-1 text-xs font-semibold text-muted">{groupBy === "status" && <span aria-hidden className="task-col-dot size-2 rounded-full" />}{title} · {col.length}</h2>
              <div className="space-y-2">
                {col.map((t) => (
                  <article key={t.id} draggable={groupBy === "status" && mayMove(t)} onDragStart={() => setDragId(t.id)} onDragEnd={() => { setDragId(null); setOverId(null); }}
                    onDragOver={(e) => { if (groupBy === "status" && dragId && dragId !== t.id) { e.preventDefault(); setOverId(t.id); } }}
                    onDragLeave={() => setOverId((o) => (o === t.id ? null : o))}
                    onDrop={(e) => { if (groupBy === "status" && dragId && dragId !== t.id) { e.preventDefault(); e.stopPropagation(); reorder(dragId, t.id); } }}
                    className={`card !p-3 text-sm space-y-1 ${groupBy === "status" && mayMove(t) ? "cursor-grab" : ""} ${overId === t.id ? "ring-2 ring-primary/50" : ""}`}>
                    <p className="font-semibold"><Link href={t.href} className="hover:underline">{t.title}</Link></p>
                    {labelChips(t)}
                    {meta(t)}
                    {actions(t)}
                  </article>
                ))}
              </div>
              {groupBy === "status" && drop && quickAddForm(drop, title)}
            </section>
          );
        })}
      </div>
    </div>
  );
}
