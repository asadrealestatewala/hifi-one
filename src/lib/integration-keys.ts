// API keys of outside services, entered by a Super Admin in Settings > Integrations. Stored encrypted (AES-256-GCM, key derived from
// SESSION_SECRET with its own label), never returned to a browser and never written to the audit log. A key set in the server
// environment is the fallback when nothing was entered in the app. Free of Next.js imports so it can be tested.
import crypto from "node:crypto";
import type { PrismaClient } from "@prisma/client";

type Db = PrismaClient;
export class IntegrationKeyError extends Error {}

export const INTEGRATIONS = {
  GOOGLE_PLACES: { label: "Google Places", env: "GOOGLE_PLACES_API_KEY", usedFor: "Prospector: finding businesses by type and city (stage 1). Enable “Places API (New)” and billing for the key.", stage: "In use" },
  GOOGLE_PAGESPEED: { label: "Google PageSpeed Insights", env: "GOOGLE_PAGESPEED_API_KEY", usedFor: "Prospector: website speed and SEO checks (stage 2).", stage: "In use" },
  ANTHROPIC: { label: "Anthropic (Claude)", env: "ANTHROPIC_API_KEY", usedFor: "Partner Academy: drafting quick-check questions from a lesson script (drafts only; a person reviews and publishes them). The Ask assistant (bottom-right) also uses this key. The content calendar uses it to write a client's whole month of draft posts. Prospector uses it to write 3 to 5 AI insight points on each business found (about 1 US cent per business).", stage: "In use" },
  GEMINI: { label: "Google Gemini (images)", env: "GEMINI_API_KEY", usedFor: "Content calendar: the “Make image with AI” button on a post, using Google's image model. Create the key in Google AI Studio; each image costs about 4 to 5 cents.", stage: "In use" },
  META_APP_ID: { label: "Meta app ID (Facebook and Instagram publishing)", env: "META_APP_ID", usedFor: "Content calendar: posting approved content to clients' Facebook Pages and Instagram accounts. The number shown at the top of your app in developers.facebook.com.", stage: "In use", minLength: 5 },
  META_APP_SECRET: { label: "Meta app secret", env: "META_APP_SECRET", usedFor: "Goes with the Meta app ID: App settings → Basic → App secret in developers.facebook.com.", stage: "In use" },
  GOOGLE_SERVICE_ACCOUNT: { label: "Google service account (Search Console and Analytics, read-only)", env: "GOOGLE_SERVICE_ACCOUNT_JSON", usedFor: "Search growth dashboard: daily clicks, positions and search terms from Search Console, and visits by country and source from Google Analytics. Paste the whole JSON key file of a service account that was added as a read-only user in Search Console and as a Viewer in Analytics (or use Connect with Google below if Google will not accept the service account). Prospector also uses it to copy new searches to a Google Sheet shared with it as Editor (enable the Google Sheets API).", stage: "In use", kind: "json" },
  GOOGLE_OAUTH_CLIENT: { label: "Google sign-in client (for Connect with Google)", env: "GOOGLE_OAUTH_CLIENT_JSON", usedFor: "Search growth dashboard: lets a Super Admin connect a Google account that already sees Search Console and Analytics, instead of a service account. In Google Cloud: APIs & Services → Credentials → Create OAuth client ID → Web application, with the redirect URI shown below; then paste the downloaded JSON file (or the client ID and secret as JSON).", stage: "In use", kind: "oauth_client" },
  GOOGLE_SIGNIN: { label: "Google account (Search Console and Analytics, read-only)", env: "GOOGLE_SIGNIN_JSON", usedFor: "Search growth dashboard: the Google account whose read-only access the daily import uses. Used before the service account when both are saved. Press Connect with Google and sign in with an account that sees Search Console and Analytics.", stage: "In use", kind: "signin" },
  GA4_PROPERTY_ID: { label: "Google Analytics property ID", env: "GA4_PROPERTY_ID", usedFor: "Search growth dashboard: which Analytics property to read. The number under Admin → Property details (for example 512345678), not the G- or GTM- tag ID.", stage: "In use", minLength: 6, kind: "number" },
  BING_WEBMASTER: { label: "Bing Webmaster Tools API key", env: "BING_WEBMASTER_API_KEY", usedFor: "Search growth dashboard: daily Bing clicks, impressions and search terms (Bing also feeds ChatGPT search and Copilot). In Bing Webmaster Tools: Settings (gear) → API access → API key.", stage: "In use" },
  SEARCH_FEED_TOKEN: { label: "Search feed token (weekly content run)", env: "SEARCH_FEED_TOKEN", usedFor: "Search growth: lets the weekly content run read the search terms and content ideas from /api/search/feed. Use “Make a token”, save it here, and put the same token in the Claude cloud environment as HIFI_SEARCH_FEED_TOKEN. Remove it here to switch the feed off.", stage: "In use", minLength: 32, kind: "token" },
  SOCIALAPIS: { label: "SocialAPIs", env: "SOCIALAPIS_API_KEY", usedFor: "Prospector: Facebook followers and last post date (stage 3). The free plan allows 200 requests a month; each business uses 2.", stage: "In use" },
} as const;
export type IntegrationProvider = keyof typeof INTEGRATIONS;
export const PROVIDER_KEYS = Object.keys(INTEGRATIONS) as IntegrationProvider[];
export const isProvider = (v: string): v is IntegrationProvider => v in INTEGRATIONS;

const appSecret = () => process.env.SESSION_SECRET ?? "";
const derive = (secret: string) => crypto.createHash("sha256").update(`integration-key:${secret}`).digest();

export function seal(plain: string, secret: string): string {
  if (secret.length < 32) throw new IntegrationKeyError("SESSION_SECRET is missing or shorter than 32 characters on the server, so keys cannot be stored safely.");
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", derive(secret), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64")).join(".");
}
export function unseal(stored: string, secret: string): string | null {
  try {
    const [iv, tag, enc] = stored.split(".").map((p) => Buffer.from(p, "base64"));
    const d = crypto.createDecipheriv("aes-256-gcm", derive(secret), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
  } catch { return null; } // wrong secret or damaged value
}

// What a person may paste: one token with no spaces, 16 to 400 visible characters (an app ID may be shorter)
export function cleanKey(raw: string, min = 16): string {
  const v = raw.trim();
  if (v.length < min || v.length > 400) throw new IntegrationKeyError(`That does not look like an API key (it should be ${min} to 400 characters).`);
  if (!/^[\x21-\x7e]+$/.test(v)) throw new IntegrationKeyError("The key must be one piece with no spaces or line breaks. Paste it again.");
  return v;
}

// A Google service account key file: JSON with the account's email and private key. Only those parts are kept.
export function cleanServiceAccount(raw: string): string {
  let j: { type?: unknown; client_email?: unknown; private_key?: unknown; private_key_id?: unknown };
  try { j = JSON.parse(raw.trim()); } catch { throw new IntegrationKeyError("Paste the whole JSON key file (it starts with { and ends with })."); }
  if (j.type !== "service_account" || typeof j.client_email !== "string" || !/^[^@\s]+@[^@\s]+\.iam\.gserviceaccount\.com$/.test(j.client_email)) throw new IntegrationKeyError("That is not a service account key file. In Google Cloud: IAM → Service accounts → Keys → Add key → JSON.");
  if (typeof j.private_key !== "string" || !j.private_key.includes("BEGIN PRIVATE KEY")) throw new IntegrationKeyError("The key file has no private key. Download a new JSON key and paste all of it.");
  return JSON.stringify({ type: "service_account", client_email: j.client_email, private_key: j.private_key, private_key_id: typeof j.private_key_id === "string" ? j.private_key_id : "" });
}

// A Google OAuth client: the JSON file Google Cloud offers to download ({"web": {...}}), or {"client_id", "client_secret"}
export function cleanOAuthClient(raw: string): string {
  let j: Record<string, unknown>;
  try { j = JSON.parse(raw.trim()) as Record<string, unknown>; } catch { throw new IntegrationKeyError("Paste the downloaded client JSON file (it starts with { and ends with })."); }
  const inner = (j.web ?? j.installed ?? j) as { client_id?: unknown; client_secret?: unknown };
  if (typeof inner.client_id !== "string" || !/^[\w-]+\.apps\.googleusercontent\.com$/.test(inner.client_id)) throw new IntegrationKeyError("That is not a Google OAuth client. The client ID ends in .apps.googleusercontent.com.");
  if (typeof inner.client_secret !== "string" || !/^[\x21-\x7e]{10,200}$/.test(inner.client_secret)) throw new IntegrationKeyError("The client secret is missing. Download the JSON file again, or include client_secret.");
  return JSON.stringify({ client_id: inner.client_id, client_secret: inner.client_secret });
}

// A kept Google sign-in: the refresh token and the account's email. Written by the Connect with Google callback, not typed.
export function cleanSignIn(raw: string): string {
  let j: { refresh_token?: unknown; email?: unknown };
  try { j = JSON.parse(raw) as typeof j; } catch { throw new IntegrationKeyError("Use Connect with Google to sign in; this cannot be pasted."); }
  if (typeof j.refresh_token !== "string" || j.refresh_token.length < 20 || j.refresh_token.length > 2000) throw new IntegrationKeyError("Use Connect with Google to sign in; this cannot be pasted.");
  return JSON.stringify({ refresh_token: j.refresh_token, email: typeof j.email === "string" ? j.email.slice(0, 200) : "" });
}

function cleanValue(provider: IntegrationProvider, raw: string): { value: string; hint: string } {
  const cfg = INTEGRATIONS[provider];
  const kind = "kind" in cfg ? cfg.kind : "key";
  if (kind === "oauth_client") { const value = cleanOAuthClient(raw); return { value, hint: (JSON.parse(value) as { client_id: string }).client_id.split(".")[0].slice(0, 24) }; }
  if (kind === "signin") { const value = cleanSignIn(raw); return { value, hint: (JSON.parse(value) as { email: string }).email || "Google account" }; }
  if (kind === "json") { const value = cleanServiceAccount(raw); return { value, hint: (JSON.parse(value) as { client_email: string }).client_email.split("@")[0].slice(-12) }; }
  if (kind === "number") { const v = raw.trim(); if (!/^\d{6,15}$/.test(v)) throw new IntegrationKeyError("Enter the property ID: only digits, for example 512345678 (not the G- or GTM- tag)."); return { value: v, hint: v.slice(-4) }; }
  const value = cleanKey(raw, "minLength" in cfg ? cfg.minLength : 16);
  return { value, hint: value.slice(-4) };
}

export async function setKey(db: Db, p: { organizationId: string; provider: IntegrationProvider; value: string; userId: string; secret?: string }) {
  const { value, hint } = cleanValue(p.provider, p.value);
  const valueEnc = seal(value, p.secret ?? appSecret());
  await db.integrationKey.upsert({
    where: { organizationId_provider: { organizationId: p.organizationId, provider: p.provider } },
    update: { valueEnc, hint, updatedById: p.userId }, create: { organizationId: p.organizationId, provider: p.provider, valueEnc, hint, updatedById: p.userId },
  });
  return { hint };
}
export async function clearKey(db: Db, p: { organizationId: string; provider: IntegrationProvider }) {
  return (await db.integrationKey.deleteMany({ where: { organizationId: p.organizationId, provider: p.provider } })).count;
}

// The key to use for a call: the one entered in the app, else the server environment's. Undefined means "not configured".
export async function getKey(db: Db, organizationId: string, provider: IntegrationProvider, env: Record<string, string | undefined> = process.env, secret = appSecret()): Promise<string | undefined> {
  const row = await db.integrationKey.findUnique({ where: { organizationId_provider: { organizationId, provider } } });
  if (row) { const v = unseal(row.valueEnc, secret); if (v) return v; }
  return env[INTEGRATIONS[provider].env]?.trim() || undefined;
}

export type KeyStatus = { provider: IntegrationProvider; source: "app" | "server" | null; hint: string | null; updatedAt: Date | null; unreadable: boolean };
// For the settings screen: where each key comes from. Never the key itself.
export async function keyStatuses(db: Db, organizationId: string, env: Record<string, string | undefined> = process.env, secret = appSecret()): Promise<KeyStatus[]> {
  const rows = await db.integrationKey.findMany({ where: { organizationId } });
  return PROVIDER_KEYS.map((provider) => {
    const row = rows.find((r) => r.provider === provider);
    const readable = row ? unseal(row.valueEnc, secret) !== null : false;
    if (row && readable) return { provider, source: "app", hint: row.hint, updatedAt: row.updatedAt, unreadable: false };
    if (env[INTEGRATIONS[provider].env]?.trim()) return { provider, source: "server", hint: null, updatedAt: null, unreadable: Boolean(row) };
    return { provider, source: null, hint: null, updatedAt: row?.updatedAt ?? null, unreadable: Boolean(row) };
  });
}
export const isConfigured = async (db: Db, organizationId: string, provider: IntegrationProvider) => (await getKey(db, organizationId, provider)) !== undefined;
