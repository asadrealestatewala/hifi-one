// Where a website lead came from: the search engine, AI answer engine, social network or site that first sent the visitor,
// the first page they saw, and their likely country. The website remembers the first visit in the visitor's own browser
// (FirstTouch.tsx) and sends it with the form; this file turns it into the lead's source fields. Pure rules, no imports, tested.

export type Channel = "organic" | "ai" | "social" | "referral" | "direct" | "campaign";
export type Engine = { key: string; label: string; channel: Channel };

// Host suffix -> engine. Longer, more specific hosts first (gemini.google.com before google.*).
const ENGINES: [RegExp, Engine][] = [
  [/(^|\.)(chatgpt\.com|chat\.openai\.com|openai\.com)$/, { key: "chatgpt", label: "ChatGPT", channel: "ai" }],
  [/(^|\.)perplexity\.ai$/, { key: "perplexity", label: "Perplexity", channel: "ai" }],
  [/(^|\.)gemini\.google\.com$/, { key: "gemini", label: "Gemini", channel: "ai" }],
  [/(^|\.)copilot\.microsoft\.com$/, { key: "copilot", label: "Microsoft Copilot", channel: "ai" }],
  [/(^|\.)claude\.ai$/, { key: "claude", label: "Claude", channel: "ai" }],
  [/(^|\.)(you\.com|phind\.com|meta\.ai|grok\.com|chat\.deepseek\.com|chat\.mistral\.ai)$/, { key: "other-ai", label: "Another AI assistant", channel: "ai" }],
  [/(^|\.)google\.[a-z.]+$/, { key: "google", label: "Google", channel: "organic" }],
  [/(^|\.)bing\.com$/, { key: "bing", label: "Bing", channel: "organic" }],
  [/(^|\.)duckduckgo\.com$/, { key: "duckduckgo", label: "DuckDuckGo", channel: "organic" }],
  [/(^|\.)(yahoo\.com|search\.yahoo\.[a-z.]+)$/, { key: "yahoo", label: "Yahoo", channel: "organic" }],
  [/(^|\.)(ecosia\.org|search\.brave\.com|yandex\.[a-z.]+|baidu\.com)$/, { key: "other-search", label: "Another search engine", channel: "organic" }],
  [/(^|\.)(facebook\.com|fb\.com|instagram\.com|l\.instagram\.com)$/, { key: "meta", label: "Facebook or Instagram", channel: "social" }],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, { key: "linkedin", label: "LinkedIn", channel: "social" }],
  [/(^|\.)(t\.co|x\.com|twitter\.com)$/, { key: "x", label: "X (Twitter)", channel: "social" }],
  [/(^|\.)(tiktok\.com|youtube\.com|reddit\.com|pinterest\.com|wa\.me|whatsapp\.com)$/, { key: "other-social", label: "Social media", channel: "social" }],
];

export const OWN_HOSTS = /(^|\.)hifimarketing\.co$/;

const hostOf = (v: string | null | undefined): string | null => {
  if (!v) return null;
  const raw = v.trim().toLowerCase();
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(raw) ? raw : `https://${raw}`);
    return u.hostname.replace(/^www\./, "") || null;
  } catch {
    return null;
  }
};

// The engine behind a referrer or a utm_source value ("chatgpt.com", "perplexity", "google"). Null for our own site or nothing.
export function engineFor(value: string | null | undefined): Engine | null {
  const host = hostOf(value);
  if (!host || OWN_HOSTS.test(host) || host === "localhost") return null;
  for (const [re, e] of ENGINES) if (re.test(host)) return e;
  // Bare words people put in utm_source, such as "chatgpt" or "google"
  const word = (value ?? "").trim().toLowerCase();
  for (const [, e] of ENGINES) if (word === e.key) return e;
  return { key: host.slice(0, 80), label: host.slice(0, 80), channel: "referral" };
}

// Country from the browser's time zone. Only zones that belong to one country are mapped, so nothing is guessed.
const ZONES: Record<string, string> = {
  "Europe/London": "United Kingdom", "Europe/Belfast": "United Kingdom", "Europe/Guernsey": "United Kingdom", "Europe/Jersey": "United Kingdom", "Europe/Isle_of_Man": "United Kingdom",
  "Europe/Dublin": "Ireland", "Asia/Karachi": "Pakistan", "Asia/Dubai": "United Arab Emirates", "Asia/Riyadh": "Saudi Arabia", "Asia/Qatar": "Qatar",
  "Asia/Kolkata": "India", "Asia/Calcutta": "India", "Australia/Sydney": "Australia", "Australia/Melbourne": "Australia", "Australia/Perth": "Australia", "Australia/Brisbane": "Australia",
};
const US_ZONES = new Set([
  "America/New_York", "America/Detroit", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "America/Boise",
  "America/Juneau", "America/Indiana/Indianapolis", "America/Kentucky/Louisville", "America/Menominee", "America/Nome", "America/Sitka", "America/Adak", "Pacific/Honolulu",
  "US/Eastern", "US/Central", "US/Mountain", "US/Pacific", "US/Alaska", "US/Hawaii", "US/Arizona",
]);
const CA_ZONES = new Set(["America/Toronto", "America/Vancouver", "America/Edmonton", "America/Winnipeg", "America/Halifax", "America/St_Johns", "America/Regina"]);

export const validTimeZone = (tz: unknown): string | null =>
  typeof tz === "string" && /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){1,2}$/.test(tz.trim()) && tz.length <= 60 ? tz.trim() : null;

export function countryFromTimeZone(tz: unknown): string | null {
  const z = validTimeZone(tz);
  if (!z) return null;
  if (US_ZONES.has(z) || z.startsWith("America/Indiana/") || z.startsWith("America/Kentucky/") || z.startsWith("America/North_Dakota/")) return "United States";
  if (CA_ZONES.has(z)) return "Canada";
  return ZONES[z] ?? null;
}

const CHANNEL_WORDS: Record<Channel, string> = { organic: "search", ai: "AI answer", social: "social media", referral: "a link on another website", direct: "a direct visit", campaign: "a campaign link" };

const pathOf = (url: string | null) => { try { return url ? new URL(url).pathname : null; } catch { return null; } };
const safeUrl = (v: unknown): string | null => {
  if (typeof v !== "string" || !v.trim()) return null;
  try { const u = new URL(v.trim()); return u.protocol === "https:" || u.protocol === "http:" ? u.toString().slice(0, 500) : null; } catch { return null; }
};
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export type Attribution = { utmSource: string | null; utmMedium: string | null; utmCampaign: string | null; landingUrl: string | null; country: string | null; timezone: string | null; summary: string | null };

// Our own pages link to the contact form with utm_source=website (which page the button was on). That says nothing about how the
// visitor reached us, so the first referrer wins over it; the page is kept as the campaign. Real campaign tags (an ad, a newsletter,
// ChatGPT's own utm_source=chatgpt.com) are kept as they are.
export function attributeLead(i: Record<string, unknown>): Attribution {
  // Tags on the form page itself win; when they are only our own button tags, the first visit's campaign tags (if any) take over.
  const pageOwn = str(i.utm_source, 80).toLowerCase() === "website";
  const firstTagged = !!str(i.first_utm_source, 80);
  const useFirst = (!str(i.utm_source, 80) || pageOwn) && firstTagged;
  const utmSource = useFirst ? str(i.first_utm_source, 80) : str(i.utm_source, 80);
  const utmMedium = useFirst ? str(i.first_utm_medium, 80) : str(i.utm_medium, 80);
  const utmCampaign = (useFirst ? str(i.first_utm_campaign, 120) : "") || str(i.utm_campaign, 120);
  const internal = !utmSource || utmSource.toLowerCase() === "website";
  const firstLanding = safeUrl(i.first_landing_url);
  const landingUrl = firstLanding ?? safeUrl(i.landing_url ?? i.page_url);
  const timezone = validTimeZone(i.timezone ?? i.tz);
  const country = str(i.country, 80) || countryFromTimeZone(timezone);

  let engine: Engine | null;
  let source: string | null;
  let medium: string | null;
  if (!internal) {
    engine = engineFor(utmSource);
    source = utmSource;
    medium = utmMedium || (engine && engine.channel !== "referral" ? engine.channel : "campaign");
  } else {
    engine = engineFor(str(i.first_referrer, 500));
    source = engine ? engine.key : "direct";
    medium = engine ? engine.channel : "direct";
  }
  const how = !internal && engine?.channel === "referral" ? `campaign "${utmSource}"${utmMedium ? ` (${utmMedium})` : ""}`
    : engine ? `${engine.label} (${CHANNEL_WORDS[engine.channel]})` : CHANNEL_WORDS.direct;
  const first = pathOf(landingUrl);
  const summary = [`Found us through ${how}.`, first ? `First page: ${first}.` : "", country ? `Country${str(i.country, 80) ? "" : " (from the browser's time zone)"}: ${country}.` : ""].filter(Boolean).join(" ");
  return { utmSource: source, utmMedium: medium, utmCampaign: utmCampaign || null, landingUrl, country: country || null, timezone, summary };
}

// The words staff see for a lead's stored source and medium.
export function describeSource(source: string | null, medium: string | null): string | null {
  if (!source) return null;
  if (source === "direct") return "Direct visit (typed the address or a bookmark)";
  const e = engineFor(source);
  const label = e && e.channel !== "referral" ? e.label : source;
  const m = medium === "organic" ? "search" : medium === "ai" ? "AI answer" : medium === "social" ? "social media" : medium === "referral" ? "link from another website" : medium;
  return m ? `${label}, ${m}` : label;
}
