// Copy of Prospector results in a Google Sheet. A manager pastes a Sheet link and shares the Sheet (Editor) with the Google service account
// saved in Settings → Integrations; after that every new search's prospects are added as rows, with their emails and AI insights.
// Hifi One stays the record: the Sheet is a copy for people who work in Sheets, and nothing is read back from it.
// Free of Next.js imports; `fetch` is injectable for tests.
import type { PrismaClient } from "@prisma/client";
import { getKey } from "./integration-keys";
import { googleToken, ImportError } from "./search-import";
import { SERVICES } from "./prospect-score";

type Db = PrismaClient;
type Fetch = typeof fetch;
export class SheetError extends Error {}
const SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const API = "https://sheets.googleapis.com/v4/spreadsheets";

export const SHEET_HEADER = ["Found on", "Search", "Business", "Type", "Phone", "Email", "Website", "Address", "City", "Country", "Google rating", "Reviews", "Google Maps", "Opportunity score", "Lead with", "AI insights", "Status in Hifi One"];

export function parseSheetId(link: string): string | null {
  const m = /docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,100})/.exec(link.trim()) ?? /^([a-zA-Z0-9_-]{30,100})$/.exec(link.trim());
  return m ? m[1] : null;
}

export function serviceAccountEmail(json: string | undefined): string | null {
  if (!json) return null;
  try { return (JSON.parse(json) as { client_email?: string }).client_email ?? null; } catch { return null; }
}

function explain(status: number, body: string, email: string | null): string {
  const msg = (() => { try { return ((JSON.parse(body) as { error?: { message?: string } }).error?.message ?? "").slice(0, 160); } catch { return ""; } })();
  if (status === 403 && /has not been used|is disabled|SERVICE_DISABLED/i.test(msg)) return "The Google Sheets API is switched off for the service account's Google Cloud project. Enable “Google Sheets API” in Google Cloud, then try again.";
  if (status === 403 || status === 404) return `Google says the service account cannot open this Sheet. Share the Sheet with ${email ?? "the service account's email"} as Editor, then try again.`;
  if (status === 401) return "Google refused the service account's sign-in. Save a new JSON key in Settings → Integrations.";
  return `Google Sheets answered ${status}${msg ? `: ${msg}` : ""}`;
}

async function session(db: Db, organizationId: string, f: Fetch) {
  const json = await getKey(db, organizationId, "GOOGLE_SERVICE_ACCOUNT");
  if (!json) throw new SheetError("No Google service account is saved. A Super Admin adds its JSON key in Settings → Integrations.");
  const email = serviceAccountEmail(json);
  let token: string;
  try { token = await googleToken(json, f, Date.now(), SCOPE); }
  catch (e) { if (e instanceof ImportError || e instanceof SyntaxError) throw new SheetError("Google refused the service account's sign-in. Check the JSON key in Settings → Integrations."); throw e; }
  const call = async (url: string, init: RequestInit = {}) => {
    const r = await f(url, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" } });
    const text = await r.text();
    if (!r.ok) throw new SheetError(explain(r.status, text, email));
    return text ? (JSON.parse(text) as unknown) : null;
  };
  return { call, email };
}
const range = (tab: string, cells: string) => encodeURIComponent(`'${tab.replace(/'/g, "''")}'!${cells}`);

// Checks access, finds the first tab, writes the header row when the tab is empty, then saves the Sheet
export async function connectSheet(db: Db, p: { organizationId: string; link: string; fetch?: Fetch }): Promise<{ title: string; tab: string }> {
  const id = parseSheetId(p.link);
  if (!id) throw new SheetError("Paste the whole link of the Google Sheet (it starts with https://docs.google.com/spreadsheets/d/).");
  const { call } = await session(db, p.organizationId, p.fetch ?? fetch);
  const meta = (await call(`${API}/${id}?fields=properties.title,sheets.properties.title`)) as { properties?: { title?: string }; sheets?: { properties?: { title?: string } }[] };
  const tab = meta.sheets?.[0]?.properties?.title;
  if (!tab) throw new SheetError("The Sheet has no tab to write to.");
  const first = (await call(`${API}/${id}/values/${range(tab, "A1:A1")}`)) as { values?: string[][] };
  if (!first.values?.length) await call(`${API}/${id}/values/${range(tab, "A1")}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [SHEET_HEADER] }) });
  await db.prospectorSettings.upsert({ where: { organizationId: p.organizationId }, update: { sheetId: id, sheetTab: tab, sheetError: null }, create: { organizationId: p.organizationId, sheetId: id, sheetTab: tab } });
  return { title: meta.properties?.title ?? "Google Sheet", tab };
}

export async function disconnectSheet(db: Db, organizationId: string) {
  await db.prospectorSettings.updateMany({ where: { organizationId }, data: { sheetId: null, sheetTab: null, sheetError: null } });
}

const STATUS: Record<string, string> = { NEW: "New", REVIEWED: "Reviewed", ASSIGNED: "Assigned", CONTACTED: "Contacted", NOT_INTERESTED: "Not interested", SENT_TO_CRM: "Converted", DISMISSED: "Dismissed" };

export async function sheetRows(db: Db, organizationId: string, searchId: string): Promise<string[][]> {
  const search = await db.prospectSearch.findFirst({ where: { id: searchId, organizationId } });
  if (!search) return [];
  const rows = await db.prospect.findMany({ where: { organizationId, searchId, status: { not: "DISMISSED" } }, orderBy: [{ score: { sort: "desc", nulls: "last" } }, { name: "asc" }] });
  const found = search.createdAt.toISOString().slice(0, 10);
  return rows.map((r) => [
    found, search.query, r.name, r.primaryType?.replace(/_/g, " ") ?? "", r.phone ?? "", r.email ?? "", r.website ?? "", r.address ?? "", r.city ?? "", r.country ?? "",
    r.rating != null ? String(r.rating) : "", r.ratingCount != null ? String(r.ratingCount) : "", r.mapsUrl ?? "", r.score != null ? String(r.score) : "",
    r.scoreService ? SERVICES[r.scoreService as keyof typeof SERVICES]?.label ?? r.scoreService : "",
    Array.isArray(r.insights) ? (r.insights as string[]).map((x) => `• ${x}`).join("\n") : "", STATUS[r.status] ?? r.status,
  ].map((v) => (/^[=+\-@]/.test(v) ? `'${v}` : v))); // a value starting with = + - @ would become a formula in Sheets
}

// Adds one search's prospects to the Sheet. Does nothing when no Sheet is set; a failure is kept on the settings for managers to see.
export async function syncSearchToSheet(db: Db, p: { organizationId: string; searchId: string; fetch?: Fetch; now?: Date }): Promise<{ status: "ok" | "off" | "failed"; rows: number; message: string }> {
  const s = await db.prospectorSettings.findUnique({ where: { organizationId: p.organizationId } });
  if (!s?.sheetId || !s.sheetTab) return { status: "off", rows: 0, message: "No Google Sheet is set." };
  const search = await db.prospectSearch.findFirst({ where: { id: p.searchId, organizationId: p.organizationId }, select: { sheetSyncedAt: true } });
  if (!search) return { status: "off", rows: 0, message: "Search not found." };
  if (search.sheetSyncedAt) return { status: "ok", rows: 0, message: "Already in the Sheet." }; // never added twice
  try {
    const values = await sheetRows(db, p.organizationId, p.searchId);
    if (values.length) {
      const { call } = await session(db, p.organizationId, p.fetch ?? fetch);
      await call(`${API}/${s.sheetId}/values/${range(s.sheetTab, "A1")}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { method: "POST", body: JSON.stringify({ values }) });
    }
    await db.prospectSearch.update({ where: { id: p.searchId }, data: { sheetSyncedAt: p.now ?? new Date() } });
    if (s.sheetError) await db.prospectorSettings.update({ where: { organizationId: p.organizationId }, data: { sheetError: null } });
    return { status: "ok", rows: values.length, message: `${values.length} rows added to the Google Sheet.` };
  } catch (e) {
    if (!(e instanceof SheetError)) throw e;
    await db.prospectorSettings.update({ where: { organizationId: p.organizationId }, data: { sheetError: e.message } });
    return { status: "failed", rows: 0, message: e.message };
  }
}
