// Google Analytics on the public website (hifimarketing.co) only. The ERP, the Client portal, the partner and vendor areas never load it,
// so no private screen, name or figure can reach Analytics. The container ID can be changed or switched off with GOOGLE_TAG_ID
// ("off" turns it off); development and test builds never load it, so local clicks do not count as visitors.
export const DEFAULT_GOOGLE_TAG_ID = "GTM-MP28KXJT";

// Google tag and Tag Manager IDs look like GTM-XXXX, G-XXXX or GT-XXXX. Anything else is refused, because the ID is written into a script.
const TAG_ID = /^(GTM|G|GT|AW)-[A-Z0-9]{4,20}$/;

export function googleTagId(env: { NODE_ENV?: string; GOOGLE_TAG_ID?: string } = process.env): string | null {
  if (env.NODE_ENV !== "production") return null;
  const raw = (env.GOOGLE_TAG_ID ?? DEFAULT_GOOGLE_TAG_ID).trim().toUpperCase();
  if (raw === "" || raw === "OFF") return null;
  return TAG_ID.test(raw) ? raw : null;
}

export const googleTagSrc = (id: string) => `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`;

// Hosts the tag loads from and reports to; the public website's Content-Security-Policy allows exactly these (next.config.ts).
export const GOOGLE_TAG_CSP = {
  script: ["https://*.googletagmanager.com"],
  img: ["https://*.google-analytics.com", "https://*.googletagmanager.com"],
  connect: ["https://*.google-analytics.com", "https://*.analytics.google.com", "https://*.googletagmanager.com"],
};

// Public website routes, as Next header sources: "/", every /site page (blog, guides, SEO pages) and the Partner Stack pages.
export const PUBLIC_SITE_SOURCES = ["/", "/site/:path*", "/partners/:path*"];
