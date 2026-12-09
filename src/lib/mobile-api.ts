// Plumbing for the native mobile app's JSON API (/api/mobile/v1/*).
// The app signs in with the same account rules as the website (same password check, lockout, onboarding gate and two-step
// verification), then holds the same signed session token in the phone's secure storage and sends it as a bearer token.
// Sessions are the ordinary database sessions: signing out or deactivating a person ends the app session too.
import { db } from "./db";
import { json } from "./agent-http";
import { toActor, userFromToken, type SessionUser } from "./auth";
import { needsMfaSetup } from "./mfa-policy";
import { limiter } from "./rate-limit";

export { json };

export const bearerToken = (req: Request) => {
  const h = req.headers.get("authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : null;
};

// Who may use which part of the app. Staff get the staff screens; clients (with their own client record) get the client area;
// partners and vendors get their portal as website pages inside the app plus the shared parts (inbox, alerts, menu).
// (the rule itself lives in mobile-kind.ts, free of server-only imports so it can be tested directly)
import { NOT_FOR_APP, isApprover, mobileKind, staffSections, type MobileKind } from "./mobile-kind";
export { NOT_FOR_APP, mobileKind, type MobileKind } from "./mobile-kind";

// Every mobile route calls one of the guards below first, so authorization is decided on the server for each request.
async function mobileSession(req: Request, allowed: MobileKind[], permission?: string): Promise<{ user: SessionUser; token: string } | Response> {
  const token = bearerToken(req);
  if (!token) return json({ error: "Sign in to continue." }, 401);
  const user = await userFromToken(token);
  if (!user) return json({ error: "Your session has ended. Sign in again." }, 401);
  if (!limiter("mobile-user", 600, 600_000).take(user.id)) return json({ error: "Too many requests. Please wait a moment." }, 429);
  const kind = mobileKind(user);
  if (!kind) return json({ error: NOT_FOR_APP }, 403);
  if (!allowed.includes(kind)) return json({ error: kind === "staff" ? "This part of the app is for Clients." : "This part of the app is for the Hifi team." }, 403);
  if (user.mustChangePassword) return json({ error: "Set a new password on the website first, then sign in again.", code: "password_change" }, 403);
  if (needsMfaSetup(user)) return json({ error: "Your role requires two-step verification. Set it up on the website first.", code: "mfa_setup" }, 403);
  if (permission && !user.permissions.has(permission as never)) return json({ error: "You do not have access to this." }, 403);
  return { user, token };
}

// Staff screens (tasks, attendance, leave, phone support). `permission` additionally requires one named permission.
// The staff check is user.userType !== "EMPLOYEE" -> refused, through mobileKind.
export const requireMobileUser = (req: Request, permission?: string) => mobileSession(req, ["staff"], permission);

// The client area. The client id always comes from the signed-in person's own record, never from the request.
export async function requireMobileClient(req: Request): Promise<{ user: SessionUser & { clientId: string }; token: string } | Response> {
  const a = await mobileSession(req, ["client"]);
  return a as { user: SessionUser & { clientId: string }; token: string } | Response;
}

// Shared by everyone: the signed-in person, their inbox, phone registration for alerts, the menu, website pages, sign-out.
export const requireMobileAccount = (req: Request) => mobileSession(req, ["staff", "client", "partner", "vendor"]);

export const isResponse = (x: unknown): x is Response => x instanceof Response;

// The company's local date (YYYY-MM-DD) in its time zone
export async function companyToday(organizationId: string, now = new Date()) {
  return now.toLocaleDateString("en-CA", { timeZone: await companyZone(organizationId) });
}

export async function companyZone(organizationId: string) {
  const p = await db.companyProfile.findFirst({ where: { organizationId, isDefault: true } });
  return p?.timezone ?? "UTC";
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const b = await req.json();
    return b && typeof b === "object" ? (b as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export const str = (v: unknown, max = 500) => (typeof v === "string" ? v.slice(0, max) : "");

export const publicUser = (u: SessionUser) => ({
  id: u.id, name: u.name, email: u.email, phone: u.phone, roles: u.roles, kind: mobileKind(u) ?? "staff",
  can: {
    tasks: mobileKind(u) === "staff", editTasks: u.permissions.has("tasks.edit"), attendance: u.permissions.has("self.attendance"), leave: u.permissions.has("self.leave"),
    approvals: mobileKind(u) === "staff" && isApprover(u.permissions),
    // HR section parts; each route checks its own permission again
    hrToday: u.permissions.has("attendance.view_all"), hrPeople: u.permissions.has("hr.view"), circulars: u.permissions.has("circulars.send"), items: u.permissions.has("assets.custody"),
    // Sales and Field
    salesTeam: u.permissions.has("crm.view_all"), editLeads: u.permissions.has("crm.edit"), demos: u.permissions.has("prospector.schedule_demo"),
    fieldCapture: u.permissions.has("field.capture"), fieldReview: u.permissions.has("field.review"),
    // Projects, Support, Content
    projects: u.permissions.has("projects.view"), support: u.permissions.has("support.view"), supportManage: u.permissions.has("support.manage"),
    contentManage: u.permissions.has("content.manage"), contentPublish: u.permissions.has("content.publish"),
    // Money and partners (read-only for money), and the Me extras
    finance: u.permissions.has("finance.view"), partners: u.permissions.has("partners.manage"),
    payslips: u.permissions.has("self.payslip"), commissions: u.permissions.has("commissions.own"), expenses: u.permissions.has("self.expense"),
  },
  sections: mobileKind(u) === "staff" ? staffSections(u.permissions) : [],
});

// The caller as the staff services in mobile-staff.ts expect it.
export const staffCaller = (u: SessionUser) => ({ id: u.id, name: u.name, organizationId: u.organizationId, permissions: u.permissions as ReadonlySet<string>, isSuperAdmin: toActor(u).isSuperAdmin });
