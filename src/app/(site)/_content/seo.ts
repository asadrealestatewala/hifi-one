// Solution, service and guide pages written for search (generated 2026-12-03, reviewed before merge). The text lives in seo-data.ts.
import { SEO_DATA } from "./seo-data";
import { SEO_DATA_UK, UK_ALTERNATES } from "./seo-data-uk";
import { SEO_DATA_WEEKLY } from "./seo-data-weekly";

export type SeoSection = { heading: string; paragraphs: string[]; bullets: string[] };
export type SeoPage = {
  kind: "solution" | "service" | "guide";
  slug: string;
  solution: string | null;
  // "us" for the pages written for US Clients (listed on /site/us), "uk" for UK Clients (/site/uk, British English, pounds).
  market: "us" | "uk" | null;
  metaTitle: string;
  metaDescription: string;
  h1: string;
  intro: string;
  sections: SeoSection[];
  faqs: { question: string; answer: string }[];
  ctaTitle: string;
  ctaText: string;
  keywords: string[];
  // Pages added or refreshed by the weekly content run carry their own dates (YYYY-MM-DD)
  published?: string;
  updated?: string;
};

export const SEO_PUBLISHED = "2026-12-03";
export const SEO_PAGES: SeoPage[] = [...SEO_DATA, ...SEO_DATA_UK, ...SEO_DATA_WEEKLY];
// UK pages were added on 2026-12-10; weekly pages carry their own date
export const publishedOn = (p: SeoPage) => p.published ?? (p.market === "uk" ? "2026-12-10" : SEO_PUBLISHED);
export const modifiedOn = (p: SeoPage) => p.updated ?? publishedOn(p);

// The Solutions, in the order the website shows them, with the name used in the contact form.
export const SOLUTION_NAMES: Record<string, string> = { agentify: "Agentify ERP", velocity: "Velocity ERP", pharmivo: "Pharmivo", campusly: "Campusly", edcora: "Edcora" };

const BASE = { solution: "/site/solutions", service: "/site/services", guide: "/site/guides" } as const;
export const seoHref = (p: SeoPage) => `${BASE[p.kind]}/${p.slug}`;
export const seoPages = (kind: SeoPage["kind"]) => SEO_PAGES.filter((p) => p.kind === kind);
export const seoPage = (kind: SeoPage["kind"], slug: string) => SEO_PAGES.find((p) => p.kind === kind && p.slug === slug);
export const solutionPage = (id: string) => SEO_PAGES.find((p) => p.kind === "solution" && p.solution === id);
export const usPages = (kind: SeoPage["kind"]) => SEO_PAGES.filter((p) => p.kind === kind && p.market === "us");
export const ukPages = (kind: SeoPage["kind"]) => SEO_PAGES.filter((p) => p.kind === kind && p.market === "uk");
// The same service written for the other market, so Google shows the US page in the US and the UK page in the UK (hreflang)
export function counterpart(p: SeoPage): SeoPage | undefined {
  const pair = UK_ALTERNATES.find(([uk, us]) => (p.market === "uk" && uk === p.slug) || (p.market === "us" && us === p.slug));
  if (!pair) return undefined;
  return seoPage(p.kind, p.market === "uk" ? pair[1] : pair[0]);
}
export const guidesFor = (id: string) => SEO_PAGES.filter((p) => p.kind === "guide" && p.solution === id);
