import type { MetadataRoute } from "next";
import { POSTS } from "./(site)/_content/blog";
import { JOBS } from "./(site)/_content/jobs";
import { SEO_PAGES, modifiedOn, seoHref } from "./(site)/_content/seo";
import { SITE_URL } from "./(site)/_content/site";

// Every public website page, for search engines. The ERP is never listed.
export default function sitemap(): MetadataRoute.Sitemap {
  const page = (path: string, priority: number, changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] = "monthly") => ({ url: `${SITE_URL}${path}`, priority, changeFrequency });
  return [
    page("/", 1, "weekly"),
    ...["/site/services", "/site/pricing", "/site/contact", "/site/app"].map((p) => page(p, 0.9)),
    ...["/site/about", "/site/team", "/site/careers", "/site/blog"].map((p) => page(p, 0.7)),
    page("/partners", 0.8),
    page("/site/asad", 0.8),
    ...["/site/solutions", "/site/guides", "/site/us", "/site/uk"].map((p) => page(p, 0.8, "weekly")),
    ...SEO_PAGES.map((p) => ({ ...page(seoHref(p), p.kind === "guide" ? 0.6 : 0.9), lastModified: modifiedOn(p) })),
    ...["/site/privacy", "/site/data-deletion"].map((p) => page(p, 0.3, "yearly")),
    page("/site/careers/jobs", 0.8, "weekly"),
    ...JOBS.map((j) => page(`/site/careers/jobs/${j.id}`, 0.6, "weekly")),
    ...POSTS.map((p) => ({ ...page(`/site/blog/${p.slug}`, 0.6), lastModified: p.date })),
  ];
}
