// The project Tasks tab remembers List, Board or Timeline per browser in a plain cookie (no personal data), so the page
// opens on the person's last choice without a flash.
export const TASK_VIEWS = ["board", "list", "timeline"] as const;
export type TaskView = (typeof TASK_VIEWS)[number];
export const TASK_VIEW_COOKIE = "hifi_task_view";
export const TASK_VIEW_LABEL: Record<TaskView, string> = { board: "Board", list: "List", timeline: "Timeline" };
export function readTaskView(v: string | undefined | null): TaskView {
  return (TASK_VIEWS as readonly string[]).includes(v ?? "") ? (v as TaskView) : "board";
}
