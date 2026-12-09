import { cache } from "react";
import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { limiter } from "./rate-limit";
import { checkSecondFactor } from "./mfa";
import { needsMfaSetup } from "./mfa-policy";
import { parseLoginIdentifier } from "./login-identifier";
import { signInBlock } from "./onboarding";
import { ALL_PERMISSIONS, type PermissionKey } from "./permissions";
import { VIEW_AS_COOKIE, VIEW_AS_USER_COOKIE, canPreviewRole, canViewAsUser, previewPermissions } from "./view-as";

const COOKIE = "hifi_session";
const SESSION_HOURS = 12;
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be set (32+ characters)");
  return new TextEncoder().encode(s);
}

export type SessionUser = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  organizationId: string;
  userType: string;
  mustChangePassword: boolean;
  clientId: string | null;
  vendorId: string | null;
  permissions: Set<PermissionKey>;
  roles: string[];
  roleKeys: string[];
  totpEnabled: boolean;
  mfaRequired: boolean;
  // True for a person who really holds Super Admin, also while they preview another role (permissions and roles then show the previewed role)
  realSuperAdmin: boolean;
  // Set while a Super Admin previews another role
  viewAs: { roleKey: string; roleName: string } | null;
  // Set while a Super Admin looks at one person's own view (read-only). Everything above then belongs to that person; the Super Admin is named here.
  viewAsPerson: { adminId: string; adminName: string; userId: string; userName: string; userType: string } | null;
};

const MFA_COOKIE = "hifi_mfa_pending";

type LoginResult = { ok: true; mfa?: boolean; userType: string } | { ok: false; error: string };

// Creates the database session and its signed token. The browser keeps the token in a cookie; the mobile app keeps it in the phone's secure storage.
export async function createSession(user: { id: string; organizationId: string }, meta: { userAgent: string | null; ip: string | null }) {
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 3600_000);
  const session = await db.session.create({ data: { userId: user.id, expiresAt, userAgent: meta.userAgent, ip: meta.ip } });
  await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
  await db.auditLog.create({
    data: { organizationId: user.organizationId, actorId: user.id, action: "auth.login", entity: "Session", entityId: session.id },
  });
  const token = await new SignJWT({ sid: session.id }).setProtectedHeader({ alg: "HS256" }).setExpirationTime(expiresAt).sign(secret());
  return { token, expiresAt };
}

async function startSession(user: { id: string; organizationId: string }) {
  const h = await headers();
  const { token, expiresAt } = await createSession(user, { userAgent: h.get("user-agent"), ip: h.get("x-forwarded-for") });
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires: expiresAt });
}

type DbUser = NonNullable<Awaited<ReturnType<typeof db.user.findUnique>>>;

// Steps shared by the website and the mobile app: rate limits, lookup, lockout, password, and the onboarding gate.
// Returns the user when the password was right; the caller then handles two-step verification and the session.
export async function checkCredentials(identifier: string, password: string, ipHeader: string | null): Promise<{ ok: true; user: DbUser } | { ok: false; error: string }> {
  const generic = { ok: false as const, error: "Invalid email, phone number or password." };
  const id = parseLoginIdentifier(identifier);
  const ip = ipHeader?.split(",")[0].trim() || "local";
  if (!limiter("login-ip", 20, 10 * 60_000).take(ip) || !limiter("login-email", 8, 10 * 60_000).take(id?.value ?? identifier.trim().toLowerCase())) {
    return { ok: false, error: "Too many sign-in attempts. Please wait a few minutes and try again." };
  }
  if (!id) return generic;
  const user = await db.user.findUnique({ where: id.kind === "email" ? { email: id.value } : { phone: id.value } });
  if (!user || !user.active) return generic;
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    return { ok: false, error: "Account temporarily locked after repeated failed sign-ins. Try again later." };
  }
  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    const failed = user.failedLogins + 1;
    await db.user.update({
      where: { id: user.id },
      data: failed >= MAX_FAILED ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) } : { failedLogins: failed },
    });
    await db.auditLog.create({ data: { organizationId: user.organizationId, actorId: user.id, action: "auth.login_failed", entity: "User", entityId: user.id } });
    return generic;
  }
  // New staff accounts wait for a verified email and an approver (src/lib/onboarding.ts). Said only after the password was right.
  const pending = await signInBlock(db, user.id);
  if (pending) return { ok: false, error: pending };
  return { ok: true, user };
}

// Sign in with the registered email or registered contact number, plus the password. The identifier is normalised
// first, so "+92 300 1234567", "03001234567" and "+923001234567" all find the same account. Messages never say
// which part was wrong, and attempts are limited per address and per identifier.
export async function login(identifier: string, password: string): Promise<LoginResult> {
  const checked = await checkCredentials(identifier, password, (await headers()).get("x-forwarded-for"));
  if (!checked.ok) return checked;
  const user = checked.user;
  if (user.totpEnabled) {
    // Password is right, but no session exists until the second factor is proven. The pending cookie only proves step one.
    const token = await new SignJWT({ uid: user.id, purpose: "mfa" }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("5m").sign(secret());
    (await cookies()).set(MFA_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 300 });
    return { ok: true, mfa: true, userType: user.userType };
  }
  await startSession(user);
  return { ok: true, userType: user.userType };
}

// Step two of sign-in for accounts with an authenticator app. Accepts a 6-digit code or one recovery code.
export async function completeMfaLogin(code: string): Promise<{ ok: true } | { ok: false; error: string; restart?: boolean }> {
  const jar = await cookies();
  const pending = jar.get(MFA_COOKIE)?.value;
  let uid: string;
  try {
    const { payload } = await jwtVerify(pending ?? "", secret());
    if (payload.purpose !== "mfa") throw new Error("wrong purpose");
    uid = String(payload.uid);
  } catch {
    return { ok: false, error: "Your sign-in timed out. Please start again.", restart: true };
  }
  if (!limiter("mfa-user", 6, 10 * 60_000).take(uid)) return { ok: false, error: "Too many attempts. Please wait a few minutes and try again." };
  const user = await db.user.findUnique({ where: { id: uid } });
  if (!user || !user.active || !user.totpEnabled) return { ok: false, error: "Your sign-in timed out. Please start again.", restart: true };
  const result = await checkSecondFactor(db, user, code, process.env.SESSION_SECRET ?? "");
  if (!result.ok) {
    await db.auditLog.create({ data: { organizationId: user.organizationId, actorId: user.id, action: "auth.mfa_failed", entity: "User", entityId: user.id } });
    return { ok: false, error: "That code is not correct." };
  }
  jar.delete(MFA_COOKIE);
  if (result.usedRecoveryCode) await db.auditLog.create({ data: { organizationId: user.organizationId, actorId: user.id, action: "auth.recovery_code_used", entity: "User", entityId: user.id } });
  await startSession(user);
  return { ok: true };
}

export async function logout() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) {
    try {
      const { payload } = await jwtVerify(token, secret());
      await db.session.updateMany({ where: { id: String(payload.sid) }, data: { revokedAt: new Date() } });
    } catch {
      // invalid token: nothing to revoke
    }
  }
  jar.delete(COOKIE);
  jar.delete(VIEW_AS_COOKIE);
  jar.delete(VIEW_AS_USER_COOKIE);
}

// Resolves a session token (cookie value or mobile bearer token) to the signed-in user, or null if it is invalid, revoked or expired.
export async function userFromToken(token: string | undefined | null): Promise<SessionUser | null> {
  if (!token) return null;
  let sid: string;
  try {
    const { payload } = await jwtVerify(token, secret());
    // Only a plain session token signs a person in; purpose-bound tokens (two-step, view-as, app page codes) never do
    if (payload.purpose !== undefined || typeof payload.sid !== "string") return null;
    sid = payload.sid;
  } catch {
    return null;
  }
  // One round trip: the session, the person, their roles and every permission come back from a single joined query
  // (the default loader made six sequential queries on every page view and server action).
  const session = await db.session.findUnique({ relationLoadStrategy: "join", where: { id: sid }, include: { user: { include: USER_INCLUDE } } });
  if (!session || session.revokedAt || session.expiresAt < new Date() || !session.user.active) return null;
  return toSessionUser(session.user);
}

const USER_INCLUDE = { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } } satisfies Prisma.UserInclude;

function toSessionUser(user: Prisma.UserGetPayload<{ include: typeof USER_INCLUDE }>): SessionUser {
  const now = new Date();
  const activeRoles = user.roles.filter((r) => !r.expiresAt || r.expiresAt > now);
  const permissions = new Set<PermissionKey>();
  for (const ur of activeRoles) {
    for (const rp of ur.role.permissions) permissions.add(rp.permission.key as PermissionKey);
  }
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    organizationId: user.organizationId,
    userType: user.userType,
    mustChangePassword: user.mustChangePassword,
    clientId: user.clientId,
    vendorId: user.vendorId,
    permissions,
    roles: activeRoles.map((r) => r.role.name),
    roleKeys: activeRoles.map((r) => r.role.key),
    totpEnabled: user.totpEnabled,
    mfaRequired: activeRoles.some((r) => r.role.requireMfa),
    realSuperAdmin: activeRoles.some((r) => r.role.key === "SUPER_ADMIN"),
    viewAs: null,
    viewAsPerson: null,
  };
}

// Browser sessions only (the mobile app never previews). A real Super Admin with a valid preview cookie gets the previewed role's permissions,
// capped to what they really hold. Two-step verification facts stay the real ones, so a preview never locks them out or lets them skip it.
async function loadSessionUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const base = await userFromToken(jar.get(COOKIE)?.value);
  if (!base || !base.realSuperAdmin) return base;
  const person = jar.get(VIEW_AS_USER_COOKIE)?.value;
  if (person) {
    const seen = await personView(base, person);
    if (seen) return seen;
  }
  const view = jar.get(VIEW_AS_COOKIE)?.value;
  if (!view) return base;
  try {
    const { payload } = await jwtVerify(view, secret());
    if (payload.purpose !== "view-as" || payload.uid !== base.id || typeof payload.roleKey !== "string" || !canPreviewRole(payload.roleKey)) return base;
    const role = await db.role.findUnique({ where: { organizationId_key: { organizationId: base.organizationId, key: payload.roleKey } }, include: { permissions: { include: { permission: true } } } });
    if (!role) return base;
    return {
      ...base,
      permissions: previewPermissions(base.permissions, role.permissions.map((p) => p.permission.key as PermissionKey)),
      roles: [role.name],
      roleKeys: [role.key],
      viewAs: { roleKey: role.key, roleName: role.name },
    };
  } catch {
    return base;
  }
}

// One person's own view, for a real Super Admin who chose to look at it. The result is that person's session as they have it (their roles, permissions,
// client or vendor record), except that their pending password change and two-step set-up are not applied (the Super Admin cannot and must not act on them).
// Nothing here can write: middleware refuses every request that changes data while the cookie is present, and audit entries are filed under the Super Admin.
async function personView(admin: SessionUser, token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, secret());
    if (payload.purpose !== "view-as-user" || payload.uid !== admin.id || typeof payload.targetId !== "string") return null;
    const target = await db.user.findFirst({ where: { id: payload.targetId, organizationId: admin.organizationId }, include: USER_INCLUDE });
    if (!target) return null;
    const seen = toSessionUser(target);
    if (!canViewAsUser(admin.id, { id: target.id, active: target.active, isSuperAdmin: seen.realSuperAdmin })) return null;
    return { ...seen, mustChangePassword: false, mfaRequired: false, realSuperAdmin: false, viewAsPerson: { adminId: admin.id, adminName: admin.name, userId: target.id, userName: target.name, userType: target.userType } };
  } catch {
    return null;
  }
}

export async function viewAsUserToken(adminId: string, targetId: string, expiresAt: Date) {
  return new SignJWT({ uid: adminId, targetId, purpose: "view-as-user" }).setProtectedHeader({ alg: "HS256" }).setExpirationTime(expiresAt).sign(secret());
}

// The preview cookie proves which role a Super Admin chose; it is only honoured for that same signed-in Super Admin.
export async function viewAsToken(userId: string, roleKey: string, expiresAt: Date) {
  return new SignJWT({ uid: userId, roleKey, purpose: "view-as" }).setProtectedHeader({ alg: "HS256" }).setExpirationTime(expiresAt).sign(secret());
}

// Second step for the mobile app: the pending token proves step one (password); the code proves step two.
export async function mfaPendingToken(userId: string) {
  return new SignJWT({ uid: userId, purpose: "mfa" }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("5m").sign(secret());
}
export async function userIdFromMfaToken(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload.purpose === "mfa" ? String(payload.uid) : null;
  } catch {
    return null;
  }
}
export async function revokeSessionToken(token: string) {
  try {
    const { payload } = await jwtVerify(token, secret());
    await db.session.updateMany({ where: { id: String(payload.sid) }, data: { revokedAt: new Date() } });
  } catch {
    // invalid token: nothing to revoke
  }
}

// Website pages inside the Android app: the app trades its own session for a one-minute, one-use code, and the in-app browser
// redeems the code for the website cookie of that same session (so signing out anywhere ends both). The code never carries
// the session id under "sid", and userFromToken refuses any token with a purpose, so a code can never act as a session itself.
export async function appWebCode(sessionToken: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(sessionToken, secret());
    if (payload.purpose !== undefined || typeof payload.sid !== "string") return null;
    return await new SignJWT({ s: payload.sid, purpose: "app-web" }).setProtectedHeader({ alg: "HS256" }).setJti(crypto.randomUUID()).setExpirationTime("60s").sign(secret());
  } catch {
    return null;
  }
}

// Redeems a code once: the session must still be live and its person active. Answers a fresh cookie token for that session.
export async function redeemAppWebCode(code: string, claim: (id: string, expiresAtMs: number) => boolean): Promise<{ token: string; expiresAt: Date; user: SessionUser } | null> {
  let sid: string;
  try {
    const { payload } = await jwtVerify(code, secret());
    if (payload.purpose !== "app-web" || typeof payload.s !== "string" || !payload.jti || !payload.exp) return null;
    if (!claim(payload.jti, payload.exp * 1000)) return null;
    sid = payload.s;
  } catch {
    return null;
  }
  const session = await db.session.findUnique({ relationLoadStrategy: "join", where: { id: sid }, include: { user: { include: USER_INCLUDE } } });
  if (!session || session.revokedAt || session.expiresAt < new Date() || !session.user.active) return null;
  const token = await new SignJWT({ sid }).setProtectedHeader({ alg: "HS256" }).setExpirationTime(session.expiresAt).sign(secret());
  return { token, expiresAt: session.expiresAt, user: toSessionUser(session.user) };
}

export const SESSION_COOKIE = COOKIE;

// One lookup per request: the layout and the page both ask, but the database is only asked once.
export const getSessionUser = cache(loadSessionUser);

// Internal pages: employees only. Portal users are sent to their own portal.
export async function requireUser(opts: { allowMustChange?: boolean; allowMfaSetup?: boolean } = {}): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  // A starting or reset password must be replaced before anything else is usable
  if (user.mustChangePassword && !opts.allowMustChange && user.userType === "EMPLOYEE") redirect("/account/password?force=1");
  // A role that requires two-step verification blocks everything except setting it up
  if (needsMfaSetup(user) && !opts.allowMfaSetup) redirect("/account/security?required=1");
  if (user.userType === "CLIENT") redirect("/portal");
  if (user.userType === "VENDOR") redirect("/vendor");
  if (user.userType === "PARTNER") redirect("/partner");
  if (user.userType !== "EMPLOYEE") redirect("/forbidden");
  return user;
}

// Where a person lands after signing in.
export const homePathFor = (userType: string | null | undefined) => (userType === "CLIENT" ? "/portal" : userType === "VENDOR" ? "/vendor" : userType === "PARTNER" ? "/partner" : "/dashboard");

// Partner portal pages: only a partner user bound to exactly one earner record. The earner always comes from the session, never from the request.
export async function requirePartnerUser() {
  const user = await getSessionUser();
  if (!user) redirect("/login?for=partner");
  if (user.userType !== "PARTNER") redirect("/forbidden");
  const earner = await db.earner.findFirst({ where: { userId: user.id, organizationId: user.organizationId, status: "ACTIVE" } });
  if (!earner) redirect("/forbidden");
  return { user, earner };
}

// Vendor portal pages: only a vendor user bound to exactly one vendor record.
export async function requireVendorUser(): Promise<SessionUser & { vendorId: string }> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.userType !== "VENDOR" || !user.vendorId) redirect("/forbidden");
  return user as SessionUser & { vendorId: string };
}

// Client portal pages: only a client user bound to exactly one client record.
export async function requireClientUser(): Promise<SessionUser & { clientId: string }> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.userType !== "CLIENT" || !user.clientId) redirect("/forbidden");
  return user as SessionUser & { clientId: string };
}

// Server-side authorization: call at the top of every protected page and action.
// A JSON route (fetched by a script on a phone, never opened in a tab) passes { json: true } and gets a 401 or 403 Response back instead of a
// redirect to the login page, which a fetch could not follow usefully; the caller returns that Response as is.
export async function requirePermission(permission: PermissionKey): Promise<SessionUser>;
export async function requirePermission(permission: PermissionKey, opts: { json: true }): Promise<SessionUser | Response>;
export async function requirePermission(permission: PermissionKey, opts?: { json: true }): Promise<SessionUser | Response> {
  if (opts?.json) {
    const user = await getSessionUser();
    if (!user || needsMfaSetup(user) || user.mustChangePassword) return Response.json({ error: "Your sign-in has expired. Sign in again; anything waiting on the phone is kept." }, { status: 401 });
    if (!user.permissions.has(permission)) return Response.json({ error: "You do not have permission to do this." }, { status: 403 });
    return user;
  }
  const user = await requireUser();
  if (!user.permissions.has(permission)) redirect("/forbidden");
  return user;
}

export async function audit(
  user: SessionUser,
  entry: { action: string; entity: string; entityId?: string; before?: unknown; after?: unknown },
) {
  // While a Super Admin looks at someone's view, whatever is logged belongs to the Super Admin, with the person named
  const v = user.viewAsPerson;
  const after = v ? { viewingAs: { userId: v.userId, name: v.userName }, ...(entry.after && typeof entry.after === "object" && !Array.isArray(entry.after) ? entry.after : { value: entry.after ?? null }) } : entry.after;
  await db.auditLog.create({
    data: {
      organizationId: user.organizationId,
      actorId: v ? v.adminId : user.id,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId,
      before: entry.before as never,
      after: after as never,
    },
  });
}

// The identity used by user and role administration rules (see accounts.ts)
export const toActor = (u: SessionUser) => ({ id: u.id, isSuperAdmin: u.roleKeys.includes("SUPER_ADMIN") || ALL_PERMISSIONS.every((k) => u.permissions.has(k)), permissions: u.permissions as ReadonlySet<string> });

// Any signed-in person of any type (staff, client, vendor). Used where access is decided by the record, not by the person's area.
export async function requireSession(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (needsMfaSetup(user)) redirect("/account/security?required=1");
  return user;
}

export const toFileActor = (u: SessionUser) => ({
  id: u.id, organizationId: u.organizationId, userType: u.userType, clientId: u.clientId, vendorId: u.vendorId, permissions: u.permissions as ReadonlySet<string>,
});
