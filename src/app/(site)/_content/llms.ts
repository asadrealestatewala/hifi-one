// The llms.txt summary (https://llmstxt.org): a plain-text briefing for AI answer engines (ChatGPT, Perplexity, Gemini, Claude) on who
// we are, what we offer and which pages to read. Built only from the website's own content files, so it never says more than the site.
import { COMPANY, EMAIL, OFFICES, PHONE, PLAN_GROUPS, SERVICES, SITE_URL, SOCIALS, SOLUTIONS, STATS, UK_WEBSITE_PLANS, US_WEBSITE_PLANS } from "./site";
import { SEO_PAGES, seoHref, type SeoPage } from "./seo";

const link = (title: string, path: string, note?: string) => `- [${title}](${SITE_URL}${path})${note ? `: ${note}` : ""}`;
const pageLine = (p: SeoPage) => link(p.h1, seoHref(p), p.metaDescription);

export function llmsTxt(full = false): string {
  const services = SEO_PAGES.filter((p) => p.kind === "service");
  const guides = SEO_PAGES.filter((p) => p.kind === "guide");
  const websites = PLAN_GROUPS.find((g) => g.id === "websites");
  const out = [
    `# ${COMPANY}`,
    "",
    `> ${COMPANY} (Hifi Marketing) is a digital agency that builds websites, runs social media, Google and Meta ads, SEO and lead generation, and develops custom CRM/ERP software. It also makes ready-to-use software Solutions for real estate, car dealers, pharmacies and schools. It serves Clients in the United States, the United Kingdom, the UAE and Pakistan.`,
    "",
    `Key facts: ${STATS.map((s) => `${s.value} ${s.label.toLowerCase()}`).join(", ")}. Email ${EMAIL}, phone and WhatsApp ${PHONE}.`,
    "",
    "Offices:",
    ...OFFICES.map((o) => `- ${o.region} (${o.kind.toLowerCase()}): ${o.lines.join(", ")}`),
    "",
    "## Services",
    ...SERVICES.map((s) => `- ${s.title}: ${s.summary}`),
    "",
    "## Solutions (our own software)",
    ...SOLUTIONS.map((s) => link(s.name, s.page, `${s.forWho}. ${s.text}`)),
    "",
    "## Prices",
    `- Website plans for US businesses, one-time: ${US_WEBSITE_PLANS.map((p) => `${p.name} ${p.price}`).join(", ")}. Details: ${SITE_URL}/site/us#pricing`,
    `- Website plans for UK businesses, one-time: ${UK_WEBSITE_PLANS.map((p) => `${p.name} ${p.price}`).join(", ")}. Details: ${SITE_URL}/site/uk#pricing`,
    ...(websites ? [`- Website plans in the UAE and Pakistan, one-time: ${websites.plans.map((p) => `${p.name} ${p.price}`).join(", ")}. Details: ${SITE_URL}/site/pricing`] : []),
    "",
    "## Key pages",
    link("Services", "/site/services"),
    link("For US businesses", "/site/us", "services, website plans in US dollars and guides for US Clients"),
    link("For UK businesses", "/site/uk", "services, website plans in pounds and guides for UK Clients, from the Milton Keynes office"),
    link("Solutions", "/site/solutions"),
    link("Pricing", "/site/pricing"),
    link("About us", "/site/about"),
    link("Contact and free quote", "/site/contact"),
    link("Partner Stack (resellers and partners)", "/partners"),
    "",
    "## Service pages",
    ...services.map(pageLine),
    "",
    full ? "## Guides" : "## Optional",
    ...(full ? guides.map(pageLine) : [link("All guides", "/site/guides", `${guides.length} practical guides on websites, SEO, ads, social media, lead generation and software for specific industries`), link("Full list of pages with summaries", "/llms-full.txt")]),
    "",
    `Follow us: ${SOCIALS.map((s) => s.href).join(" ")}`,
    "",
  ];
  return out.join("\n");
}
