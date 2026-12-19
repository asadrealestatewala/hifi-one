"use server";

import { revalidatePath } from "next/cache";
import { audit, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { planMyTask } from "@/lib/my-week";
import { TaskError } from "@/lib/tasks";

export type PlanMineResult = { ok: true } | { ok: false; error: string };

// My week's drag and drop and its "Plan for" menu. The person plans their own tasks only (rules in planMyTask); the due date
// and the assignee never change here, so nobody else is notified. Audited so a manager can see when work was planned.
export async function planMyTaskAction(taskId: string, date: string | null, index?: number): Promise<PlanMineResult> {
  const user = await requireUser();
  if (typeof taskId !== "string" || !taskId) return { ok: false, error: "Task not found." };
  if (date !== null && typeof date !== "string") return { ok: false, error: "Choose a valid day." };
  const at = typeof index === "number" && Number.isFinite(index) ? index : undefined;
  let r;
  try {
    r = await planMyTask(db, { actor: user, taskId, date, index: at });
  } catch (e) {
    if (e instanceof TaskError) return { ok: false, error: e.message };
    throw e;
  }
  if (r.before !== r.after) await audit(user, { action: "task.plan_day", entity: "Task", entityId: r.task.id, before: { plannedFor: r.before }, after: { plannedFor: r.after } });
  revalidatePath("/me/week");
  return { ok: true };
}
