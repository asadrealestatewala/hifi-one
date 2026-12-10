// Business emails from a prospect's own website: mailto links and addresses written on the page. Pure functions, no network.
// The website check reads the home page and, when it lists no email, the contact page it links to.

const EMAIL = /[a-z0-9][a-z0-9._%+-]{0,63}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}/gi;
// Addresses that are never the business: image names like logo@2x.png, platform and tracking mailboxes, placeholders
const FILE_END = /\.(png|jpe?g|gif|svg|webp|avif|css|js|ico|bmp|tiff?)$/i;
const NOT_BUSINESS = /(^|\.)(example\.(com|org|net)|sentry\.io|sentry-next\.wixpress\.com|wixpress\.com|wix\.com|godaddy\.com|domain\.com|email\.com|yourdomain\.com|yoursite\.com|test\.com|squarespace\.com|shopify\.com|wordpress\.(com|org)|cloudflare\.com)$/i;
const NOT_LOCAL = /^(noreply|no-reply|donotreply|do-not-reply|user|username|name|email|your-?email|example|test|john|johndoe|john\.doe|jane|privacy|abuse|postmaster|webmaster|hostmaster)$/i;

function decodeEntities(s: string) {
  return s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&commat;|&#64;/gi, "@").replace(/&period;/gi, ".").replace(/&amp;/gi, "&");
}

export function isBusinessEmail(e: string): boolean {
  const [local, domain] = e.split("@");
  if (!local || !domain) return false;
  if (FILE_END.test(e) || NOT_BUSINESS.test(domain) || NOT_LOCAL.test(local)) return false;
  if (/^[0-9a-f]{16,}$/i.test(local)) return false; // tracking ids
  return true;
}

const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };

// Every email on the page, best first: mailto links before plain text, the site's own domain before others (gmail and the like are fine:
// many small businesses use them). At most 5.
export function findEmails(html: string, pageUrl: string): string[] {
  const text = decodeEntities(html);
  const site = host(pageUrl);
  const seen = new Map<string, number>();
  const add = (raw: string, weight: number) => {
    const e = raw.trim().replace(/^mailto:/i, "").split("?")[0].replace(/[.,;:]+$/, "").toLowerCase();
    if (e.length > 120 || !isBusinessEmail(e) || !/^[^@\s]+@[^@\s]+$/.test(e)) return;
    const own = site && (e.endsWith(`@${site}`) || e.endsWith(`.${site}`)) ? 2 : 0;
    seen.set(e, Math.max(seen.get(e) ?? 0, weight + own));
  };
  for (const m of text.matchAll(/href\s*=\s*["']\s*mailto:([^"'>\s]+)/gi)) { try { add(decodeURIComponent(m[1]), 2); } catch { add(m[1], 2); } }
  for (const m of text.matchAll(EMAIL)) add(m[0], 1);
  return [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([e]) => e).slice(0, 5);
}

// The contact page the site links to, on the same site. Null when there is none.
export function findContactUrl(html: string, pageUrl: string): string | null {
  const site = host(pageUrl);
  const links = [...html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]{0,200}?)<\/a>/gi)];
  const ranked: { url: string; rank: number }[] = [];
  for (const [, href, label] of links) {
    if (/^(mailto|tel|javascript|whatsapp):/i.test(href)) continue;
    let url: URL;
    try { url = new URL(href, pageUrl); } catch { continue; }
    if (!/^https?:$/.test(url.protocol) || host(url.toString()) !== site) continue;
    url.hash = "";
    const path = url.pathname.toLowerCase();
    const words = label.replace(/<[^>]+>/g, " ").toLowerCase();
    const rank = /contact/.test(path) ? 3 : /contact|get in touch|reach us/.test(words) ? 2 : /about/.test(path) ? 1 : 0;
    if (rank > 0) ranked.push({ url: url.toString(), rank });
  }
  ranked.sort((a, b) => b.rank - a.rank);
  return ranked[0]?.url ?? null;
}
