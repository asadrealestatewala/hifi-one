import { audit } from "@/lib/auth";
import { db } from "@/lib/db";
import { companyToday, isResponse, json, readJson, requireMobileUser, str } from "@/lib/mobile-api";
import { loadMyWeek, planMyTask, weekOf } from "@/lib/my-week";
import { TaskError } from "@/lib/tasks";
import { getWorkingContext } from "@/lib/working-calendar";
import { addDays } from "@/lib/workload";

export const dynamic = "force-dynamic";

async function week(user: { id: string; organizationId: string }, asked: string | null) {
  const today = await companyToday(user.organizationId);
  const from = weekOf(asked, today);
  const work = await getWorkingContext(db, user.organizationId, from, addDays(from, 6));
  return loadMyWeek(db, { organizationId: user.organizationId, userId: user.id, today, week: from, calendar: work.calendar, holidays: work.holidays });
}

// My week in the app (1.4.0): the caller's own tasks by planned day, plus the "To plan" list. ?week=YYYY-MM-DD (any day of it).
export async function GET(req: Request) {
  const a = await requireMobileUser(req);
  if (isResponse(a)) return a;
  return json(await week(a.user, new URL(req.url).searchParams.get("week")));
}

// { taskId, date: "YYYY-MM-DD" | null, index?, week? } plans one of the caller's own tasks and answers with the fresh week.
export async function POST(req: Request) {
  const a = await requireMobileUser(req);
  if (isResponse(a)) return a;
  const b = await readJson(req);
  const date = b.date === null ? null : str(b.date, 10);
  const index = typeof b.index === "number" && Number.isFinite(b.index) ? b.index : undefined;
  try {
    const r = await planMyTask(db, { actor: a.user, taskId: str(b.taskId, 60), date, index });
    if (r.before !== r.after) await audit(a.user, { action: "task.plan_day", entity: "Task", entityId: r.task.id, before: { plannedFor: r.before }, after: { plannedFor: r.after, via: "mobile" } });
  } catch (e) {
    if (e instanceof TaskError) return json({ error: e.message }, 409);
    throw e;
  }
  return json(await week(a.user, typeof b.week === "string" ? b.week : date));
}
