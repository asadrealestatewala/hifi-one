// Cookie consent on the public website (hifimarketing.co). UK and European law (PECR, ePrivacy) says analytics and advertising cookies
// need the visitor's agreement first, so for visitors there the Google tag does not load until they choose "Accept". Everyone else gets
// the tag as before. Any visitor can change their choice from the footer ("Cookie settings"), and a choice is asked again after 6 months.
// There is no IP lookup: the browser's time zone decides, and the UK pages always ask. Where Google's own country check disagrees, the
// regional consent default (CONSENT_REGIONS) still keeps cookies off for those countries until the visitor accepts.

export const CONSENT_KEY = "hs-cookie-consent";
export const CONSENT_MAX_AGE = 183 * 86_400_000;
export const OPEN_SETTINGS_EVENT = "hs-cookie-settings";

export type ConsentChoice = "granted" | "denied";
type Stored = { v: ConsentChoice; at: number };
type KeyStore = Pick<Storage, "getItem" | "setItem">;

// The UK, the EEA and Switzerland, as ISO 3166-1 codes for Google's regional consent default.
export const CONSENT_REGIONS = [
  "GB", "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT",
  "RO", "SK", "SI", "ES", "SE", "IS", "LI", "NO", "CH",
];

// European time zones that are not under "Europe/" (Spanish and Portuguese islands, Iceland, Faroe Islands, Svalbard).
const OTHER_EUROPEAN_ZONES = ["Atlantic/Canary", "Atlantic/Madeira", "Atlantic/Azores", "Atlantic/Reykjavik", "Atlantic/Faroe", "Arctic/Longyearbyen"];

/** Whether this visitor must agree before the tag loads: a European time zone, an unknown one, or a UK page. */
export function needsConsent(timeZone: string | undefined, pathname: string): boolean {
  if (/^\/site\/uk(\/|$)/.test(pathname)) return true;
  if (!timeZone) return true;
  return timeZone.startsWith("Europe/") || OTHER_EUROPEAN_ZONES.includes(timeZone);
}

/** The visitor's choice, if they made one in the last 6 months. A blocked or damaged store counts as no choice. */
export function readConsent(store: KeyStore | undefined, now = Date.now()): ConsentChoice | null {
  try {
    const s = JSON.parse(store?.getItem(CONSENT_KEY) ?? "null") as Stored | null;
    if (!s || (s.v !== "granted" && s.v !== "denied") || typeof s.at !== "number" || now - s.at > CONSENT_MAX_AGE) return null;
    return s.v;
  } catch {
    return null;
  }
}

export function writeConsent(store: KeyStore | undefined, v: ConsentChoice, now = Date.now()) {
  try { store?.setItem(CONSENT_KEY, JSON.stringify({ v, at: now } satisfies Stored)); } catch { /* private mode: the choice lasts for this page only */ }
}

/** Load the tag? A choice always wins; with none, only where no consent is needed. */
export const mayLoadTag = (choice: ConsentChoice | null, asks: boolean) => (choice ? choice === "granted" : !asks);
/** Show the banner? Only to a visitor who must choose and has not. */
export const showBanner = (choice: ConsentChoice | null, asks: boolean) => !choice && asks;
