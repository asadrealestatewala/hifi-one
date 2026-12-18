import type { NextConfig } from "next";
import { GOOGLE_TAG_CSP, PUBLIC_SITE_SOURCES } from "./src/lib/google-tag";

const isProd = process.env.NODE_ENV === "production";

// Strict CSP in production. The dev server needs eval and websockets for hot reload, so it gets the other headers only.
// The public website additionally allows Google Analytics (src/lib/google-tag.ts); the ERP and the portals do not.
const cspWith = (extra: { script?: string[]; img?: string[]; connect?: string[] } = {}) => [
  "default-src 'self'",
  ["script-src 'self' 'unsafe-inline'", ...(extra.script ?? [])].join(" "), // Next injects inline bootstrap scripts; tighten with per-request nonces when hosting allows
  "style-src 'self' 'unsafe-inline'",
  ["img-src 'self' data: blob:", ...(extra.img ?? [])].join(" "),
  "font-src 'self' data:",
  ["connect-src 'self'", ...(extra.connect ?? [])].join(" "),
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");
const csp = cspWith();

const PRIVATE_PAGES = [
  "/login", "/login/:path*", "/portal", "/portal/:path*", "/vendor", "/vendor/:path*", "/partner", "/partner/:path*",
  "/join/:path*", "/room/:path*", "/invite/:path*", "/onboarding/:path*", "/reset/:path*", "/setup", "/view-as/:path*",
  "/review/:path*", "/on-computer", "/unsubscribe/:path*",
];
const siteCsp = cspWith(GOOGLE_TAG_CSP);

// The VPS deploy builds into a side folder and swaps it in only when the build succeeds, so a failed build never
// leaves the running server pointing at missing CSS and JS chunks. CI already runs tsc and eslint on every push,
// so the deploy skips them during the build; they are what ran the server out of memory.
const skipBuildChecks = process.env.SKIP_BUILD_CHECKS === "1";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  distDir: process.env.NEXT_DIST_DIR || ".next",
  typescript: { ignoreBuildErrors: skipBuildChecks },
  eslint: { ignoreDuringBuilds: skipBuildChecks },
  // Uploads travel through server actions; the file size limit itself is enforced by the file service (15 MB; the project asset library uses its own route and allows 100 MB)
  experimental: { serverActions: { bodySizeLimit: "16mb" } },
  // Resized logo and photos are kept for a day (the default re-checks every minute) and are sent as AVIF or WebP.
  images: { formats: ["image/avif", "image/webp"], minimumCacheTTL: 86400 },
  async headers() {
    return [
      // Files in /public are not fingerprinted, so Next sends them with max-age=0 and phones re-ask for every one on every visit.
      // A day of caching, then a quiet refresh in the background, keeps repeat visits fast; a replaced file shows up within a day.
      // The field-visits service worker must never be served stale, or an old version would keep running for a day
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }, { key: "Service-Worker-Allowed", value: "/" }] },
      { source: "/logo.png", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
      { source: "/site/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
      // One-time links and the pages behind them must never be cached by a browser or a proxy
      { source: "/a/:path*", headers: [{ key: "Cache-Control", value: "no-store" }, { key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      { source: "/sign/:path*", headers: [{ key: "Cache-Control", value: "no-store" }, { key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      // Sign-in pages, portals and private links stay out of search results. robots.txt already blocks crawling, but a blocked
      // URL that is linked can still be listed without a snippet; this header tells search engines not to list it at all.
      ...PRIVATE_PAGES.map((source) => ({ source, headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] })),
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // geolocation=(self): the field-visits screen reads the phone's position once when a visit is saved (decision 71); nothing tracks in the background
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), display-capture=(self), geolocation=(self), payment=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
          { key: "X-DNS-Prefetch-Control", value: "off" },
          ...(isProd
            ? [
                { key: "Content-Security-Policy", value: csp },
                { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
              ]
            : []),
        ],
      },
      // Listed after the catch-all so its policy replaces the strict one on the public website pages only
      ...(isProd ? PUBLIC_SITE_SOURCES.map((source) => ({ source, headers: [{ key: "Content-Security-Policy", value: siteCsp }] })) : []),
    ];
  },
};

export default nextConfig;
