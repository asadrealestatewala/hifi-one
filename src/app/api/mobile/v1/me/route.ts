import { db } from "@/lib/db";
import { dateInZone } from "@/lib/hr-rules";
import { companyZone, isResponse, json, publicUser, requireMobileAccount } from "@/lib/mobile-api";
import { unreadCount } from "@/lib/notifications";
import { pendingApprovals, summarise } from "@/lib/approvals";
import { currentRelease } from "@/lib/app-releases";

export const dynamic = "force-dynamic";

// The signed-in person plus the numbers the staff home screen shows. Everything is scoped to the caller.
// A client gets only who they are (user.kind "client"); their numbers come from client/home.
export async function GET(req: Request) {
  const a = await requireMobileAccount(req);
  if (isResponse(a)) return a;
  const { user } = a;
  // the version the website offers, so the app can offer a one-tap reinstall when its installed part is older
  const offered = await currentRelease(db, user.organizationId);
  const app = { android: offered ? { version: offered.version, url: "/api/app/android" } : null };
  if (user.userType !== "EMPLOYEE") return json({ user: publicUser(user), app });
  const zone = await companyZone(user.organizationId);
  const today = dateInZone(new Date(), zone);
  const dayStart = new Date(`${today}T00:00:00.000Z`);
  const dayEnd = new Date(dayStart.getTime() + 86_400_000);
  const mine = { assigneeId: user.id, project: { organizationId: user.organizationId, status: { not: "CANCELLED" as const } }, parentId: null };
  const [open, overdue, dueToday, unread, attendance, pendingLeave, waiting, mailboxes, mailUnread] = await Promise.all([
    db.task.count({ where: { ...mine, status: { not: "DONE" } } }),
    db.task.count({ where: { ...mine, status: { not: "DONE" }, dueDate: { lt: dayStart } } }),
    db.task.count({ where: { ...mine, status: { not: "DONE" }, dueDate: { gte: dayStart, lt: dayEnd } } }),
    unreadCount(db, user.id),
    user.permissions.has("self.attendance") ? db.attendanceRecord.findFirst({ where: { userId: user.id, clockOut: null }, include: { breaks: true } }) : null,
    user.permissions.has("self.leave") ? db.leaveRequest.count({ where: { userId: user.id, status: "PENDING" } }) : 0,
    // what waits for this person's decision (the same list as the website's Approvals page); client requests reach project managers too
    pendingApprovals(db, user, { rows: 0 }).then((g) => summarise(g).total),
    // company mailboxes this person belongs to (membership is the only way in), for the app's Mail button
    db.mailboxMember.count({ where: { userId: user.id, mailbox: { organizationId: user.organizationId, active: true } } }),
    db.mailThread.count({ where: { organizationId: user.organizationId, status: "OPEN", unread: { gt: 0 }, mailbox: { active: true, members: { some: { userId: user.id } } } } }),
  ]);
  return json({
    user: publicUser(user), app, timezone: zone, today,
    tasks: { open, overdue, dueToday },
    notifications: { unread },
    pendingLeave,
    approvals: { waiting },
    mail: { mailboxes, unread: mailUnread },
    clockedIn: attendance ? { since: attendance.clockIn.toISOString(), mode: attendance.workMode, onBreak: attendance.breaks.some((b) => !b.endAt) } : null,
  });
}
