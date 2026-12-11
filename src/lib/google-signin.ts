// "Connect with Google" for the Search growth import: a Super Admin signs in once with a Google account that already sees
// Search Console and Analytics, and Hifi One keeps that sign-in (a refresh token, encrypted in Settings > Integrations) with
// read-only scopes. It replaces the service account when Google will not accept a service account as a user. The OAuth client
// (client ID and secret from Google Cloud) is also entered in Settings > Integrations. Free of Next.js imports so it can be tested.
import crypto from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { appUrl } from "./email-template-store";
import { getKey, IntegrationKeyError, setKey } from "./integration-keys";

type Db = PrismaClient;
type Fetch = typeof fetch;
export type GoogleDeps = { fetch?: Fetch; secret?: string; baseUrl?: string };

// Read-only search and analytics, plus the account's email so the settings screen can say who is connected
export const GOOGLE_SIGNIN_SCOPES = ["https://www.googleapis.com/auth/webmasters.readonly", "https://www.googleapis.com/auth/analytics.readonly", "openid", "email"];

export class GoogleSignInError extends Error {}

const appSecret = (d?: GoogleDeps) => d?.secret ?? process.env.SESSION_SECRET ?? "";
export const googleCallbackUrl = (d?: GoogleDeps) => `${d?.baseUrl ?? appUrl()}/api/integrations/google/callback`;

// ---------- Signed state (15 minutes, names the person and the company) ----------

const stateSig = (payload: string, secret: string) => crypto.createHmac("sha256", secret).update(`google-oauth:${payload}`).digest("base64url");
export function signGoogleState(p: { userId: string; organizationId: string }, secret: string, nowMs = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ u: p.userId, o: p.organizationId, n: crypto.randomBytes(8).toString("hex"), e: Math.floor(nowMs / 1000) + 900 })).toString("base64url");
  return `${payload}.${stateSig(payload, secret)}`;
}
export function verifyGoogleState(state: string, secret: string, nowMs = Date.now()): { userId: string; organizationId: string } | null {
  const [payload, sig] = state.split(".");
  if (!payload || !sig || secret.length < 32) return null;
  const want = stateSig(payload, secret);
  if (want.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(sig))) return null;
  try {
    const v = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { u: string; o: string; e: number };
    if (v.e * 1000 < nowMs) return null;
    return { userId: v.u, organizationId: v.o };
  } catch { return null; }
}

// ---------- The OAuth client and the sign-in URL ----------

export async function googleClient(db: Db, organizationId: string, d?: GoogleDeps): Promise<{ clientId: string; clientSecret: string } | null> {
  const raw = await getKey(db, organizationId, "GOOGLE_OAUTH_CLIENT", process.env, appSecret(d));
  if (!raw) return null;
  try { const j = JSON.parse(raw) as { client_id?: string; client_secret?: string }; return j.client_id && j.client_secret ? { clientId: j.client_id, clientSecret: j.client_secret } : null; } catch { return null; }
}

export function googleLoginUrl(clientId: string, state: string, d?: GoogleDeps): string {
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.searchParams.set("client_id", clientId);
  u.searchParams.set("redirect_uri", googleCallbackUrl(d));
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", GOOGLE_SIGNIN_SCOPES.join(" "));
  u.searchParams.set("access_type", "offline"); // a refresh token, so the daily import works without anyone signed in
  u.searchParams.set("prompt", "consent"); // Google sends a refresh token only on a fresh consent
  u.searchParams.set("include_granted_scopes", "true");
  u.searchParams.set("state", state);
  return u.toString();
}

const short = (text: string) => { try { const j = JSON.parse(text) as { error?: string | { message?: string }; error_description?: string }; return (typeof j.error === "string" ? `${j.error}${j.error_description ? `: ${j.error_description}` : ""}` : j.error?.message ?? "").slice(0, 200); } catch { return ""; } };

// After Google sends the person back: swap the code for tokens, check the read-only scopes were granted, and keep the refresh
// token (encrypted) with the account's email. Returns the email.
export async function finishGoogleLogin(db: Db, p: { organizationId: string; userId: string; code: string }, d?: GoogleDeps): Promise<string> {
  const f = d?.fetch ?? fetch;
  const client = await googleClient(db, p.organizationId, d);
  if (!client) throw new GoogleSignInError("Enter the Google sign-in client in Settings → Integrations first.");
  const r = await f("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(30_000),
    body: new URLSearchParams({ grant_type: "authorization_code", code: p.code, client_id: client.clientId, client_secret: client.clientSecret, redirect_uri: googleCallbackUrl(d) }).toString(),
  });
  const text = await r.text();
  if (!r.ok) throw new GoogleSignInError(`Google did not accept the sign-in${short(text) ? ` (${short(text)})` : ""}. Check the client ID and secret, and that ${googleCallbackUrl(d)} is listed as an authorised redirect URI.`);
  const t = JSON.parse(text) as { access_token?: string; refresh_token?: string; scope?: string };
  if (!t.refresh_token) throw new GoogleSignInError("Google did not send a lasting sign-in. Press Connect with Google again and allow access.");
  const granted = new Set((t.scope ?? "").split(" "));
  const missing = GOOGLE_SIGNIN_SCOPES.slice(0, 2).filter((s) => !granted.has(s));
  if (missing.length) throw new GoogleSignInError("Google sign-in did not include read access to Search Console and Analytics. Press Connect with Google again and tick both boxes.");
  let email = "";
  try {
    const u = await f("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: `Bearer ${t.access_token}` }, signal: AbortSignal.timeout(30_000) });
    if (u.ok) email = String(((await u.json()) as { email?: string }).email ?? "");
  } catch { /* the email is only a label */ }
  try {
    await setKey(db, { organizationId: p.organizationId, provider: "GOOGLE_SIGNIN", value: JSON.stringify({ refresh_token: t.refresh_token, email }), userId: p.userId, secret: d?.secret });
  } catch (e) { if (e instanceof IntegrationKeyError) throw new GoogleSignInError(e.message); throw e; }
  return email;
}

// A fresh access token from the kept sign-in. Throws the token endpoint's status and body for the caller to explain.
export async function signInAccessToken(signin: string, client: { clientId: string; clientSecret: string }, f: Fetch = fetch): Promise<{ ok: true; token: string } | { ok: false; status: number; body: string }> {
  const { refresh_token } = JSON.parse(signin) as { refresh_token: string };
  const r = await f("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token, client_id: client.clientId, client_secret: client.clientSecret }).toString(),
  });
  const body = await r.text();
  if (!r.ok) return { ok: false, status: r.status, body };
  return { ok: true, token: (JSON.parse(body) as { access_token: string }).access_token };
}
