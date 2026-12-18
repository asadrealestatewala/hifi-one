"use client";

import { useState, type ReactNode } from "react";
import { TASK_VIEWS, TASK_VIEW_COOKIE, TASK_VIEW_LABEL, type TaskView } from "./task-view";

// List, Board or Timeline on the project Tasks tab; the choice is remembered for next time.
export default function TaskViews({ initial, board, list, timeline }: { initial: TaskView; board: ReactNode; list: ReactNode; timeline: ReactNode }) {
  const [view, setView] = useState<TaskView>(initial);
  function choose(v: TaskView) {
    setView(v);
    document.cookie = `${TASK_VIEW_COOKIE}=${v}; path=/; max-age=31536000; samesite=lax`;
  }
  return (
    <div className="space-y-3">
      <div className="inline-flex rounded-lg border border-border p-0.5 text-sm" role="group" aria-label="Show tasks as">
        {TASK_VIEWS.map((v) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => choose(v)}
            className={`rounded-md px-3 py-1 ${view === v ? "bg-primary/10 font-medium text-primary" : "text-muted hover:bg-hover"}`}>{TASK_VIEW_LABEL[v]}</button>
        ))}
      </div>
      {view === "board" ? board : view === "list" ? list : timeline}
    </div>
  );
}
