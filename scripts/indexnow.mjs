#!/usr/bin/env node
// Tells IndexNow engines (Bing, which also feeds ChatGPT search and Copilot, plus Yandex, Seznam and Naver) which public pages are new or
// changed, right after a deploy. Reads the live sitemap, compares it with the list sent last time (.data/indexnow-sent.json) and sends only
// the difference; the first run sends every page. Never fails a deploy: any problem is printed and the script exits 0.
// Usage: node scripts/indexnow.mjs [--all] [--dry-run]     Site: SITE_URL env or https://hifimarketing.co
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));

const SITE = (process.env.SITE_URL || "https://hifimarketing.co").replace(/\/$/, "");
const KEY = fs.readFileSync(path.resolve(HERE, "../src/lib/indexnow.ts"), "utf8").match(/INDEXNOW_KEY = "([0-9a-f]{32})"/)?.[1];
const STATE = path.resolve(HERE, "../.data/indexnow-sent.json");
const args = new Set(process.argv.slice(2));
const log = (m) => console.log(`[indexnow] ${m}`);

async function fetchText(url, tries = 6) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (r.ok) return await r.text();
      throw new Error(`HTTP ${r.status}`);
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((res) => setTimeout(res, 5000)); // the site may still be restarting after the deploy
    }
  }
}

async function main() {
  if (!KEY) return log("no key found in src/lib/indexnow.ts; nothing sent");
  const xml = await fetchText(`${SITE}/sitemap.xml`);
  const now = {};
  for (const m of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = m[1].match(/<loc>([^<]+)<\/loc>/)?.[1]?.trim();
    if (loc && loc.startsWith(SITE)) now[loc] = m[1].match(/<lastmod>([^<]+)<\/lastmod>/)?.[1] ?? "";
  }
  let before = {};
  try { before = JSON.parse(fs.readFileSync(STATE, "utf8")); } catch { /* first run */ }
  const urls = Object.keys(now).filter((u) => args.has("--all") || !(u in before) || before[u] !== now[u]);
  log(`${Object.keys(now).length} pages in the sitemap, ${urls.length} new or changed`);
  if (urls.length === 0 || args.has("--dry-run")) return;
  const host = new URL(SITE).host;
  for (let i = 0; i < urls.length; i += 10000) {
    const r = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, signal: AbortSignal.timeout(30000),
      body: JSON.stringify({ host, key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList: urls.slice(i, i + 10000) }),
    });
    log(`sent ${Math.min(10000, urls.length - i)} pages: HTTP ${r.status}`);
    if (r.status !== 200 && r.status !== 202) return log("not accepted; will try again after the next deploy");
  }
  fs.mkdirSync(path.dirname(STATE), { recursive: true });
  fs.writeFileSync(STATE, JSON.stringify(now));
}

main().catch((e) => log(`skipped: ${e.message}`)).finally(() => process.exit(0));
