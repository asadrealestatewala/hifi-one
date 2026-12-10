import type { MetadataRoute } from "next";
import { SITE_URL } from "./(site)/_content/site";
import { INDEXNOW_KEY } from "../lib/indexnow";

// Search engines and AI answer engines may read the public website ("/", /site, /partners), the llms.txt summary and the assets the
// pages need; the ERP behind sign-in is off limits to everyone. AI crawlers are named so it is clear they are welcome on the public pages
// (being read by them is how the company gets named in ChatGPT, Perplexity, Gemini and Claude answers).
const PUBLIC_ALLOW = ["/$", "/site", "/partners", "/_next/", "/llms.txt", "/llms-full.txt", `/${INDEXNOW_KEY}.txt`];
const AI_CRAWLERS = ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "Perplexity-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "Google-Extended", "Applebot-Extended", "Bingbot", "CCBot"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: PUBLIC_ALLOW, disallow: "/" },
      { userAgent: AI_CRAWLERS, allow: PUBLIC_ALLOW, disallow: "/" },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
