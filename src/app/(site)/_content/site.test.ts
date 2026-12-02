import { describe, expect, it } from "vitest";
import { PLAN_GROUPS } from "./site";
import { SEO_PAGES, seoPage } from "./seo";

const websites = PLAN_GROUPS.find((g) => g.id === "websites")!;

describe("website packages", () => {
  it("start with the US$150 Starter Website, then the AED packages", () => {
    expect(websites.plans.map((p) => [p.name, p.price])).toEqual([
      ["Starter Website", "US$150"],
      ["Express Website", "AED 999"],
      ["Professional Website", "AED 1,499"],
      ["Premium Website", "AED 2,999"],
    ]);
    expect(websites.plans.every((p) => p.note === "One-time")).toBe(true);
  });

  it("the US page quotes the same prices as the plan data", () => {
    const page = seoPage("service", "affordable-website-design-usa");
    expect(page).toBeDefined();
    const text = JSON.stringify(page);
    expect(text).toContain("US$150");
    for (const p of websites.plans.slice(1)) expect(text).toContain(p.price);
    // The AED packages are shown with the pegged rate (3.6725), rounded to whole dollars.
    for (const [aed, usd] of [[999, 272], [1499, 408], [2999, 817]]) expect(Math.round(aed / 3.6725)).toBe(usd);
  });

  it("every search page has a unique address", () => {
    const keys = SEO_PAGES.map((p) => `${p.kind}/${p.slug}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
