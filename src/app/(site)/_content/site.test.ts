import { describe, expect, it } from "vitest";
import { PLAN_GROUPS, US_WEBSITE_PLANS } from "./site";
import { SEO_PAGES, seoPage, usPages } from "./seo";

describe("website plans", () => {
  it("US plans are the US$150 / 599 / 999 / 1,999 set Asad chose, all one-time", () => {
    expect(US_WEBSITE_PLANS.map((p) => [p.name, p.price])).toEqual([
      ["Starter Website", "US$150"],
      ["Business Website", "US$599"],
      ["Professional Website", "US$999"],
      ["Premium Website", "US$1,999"],
    ]);
    expect(US_WEBSITE_PLANS.every((p) => p.note === "One-time")).toBe(true);
  });

  it("the AED packages on the Pricing page are unchanged", () => {
    expect(PLAN_GROUPS.find((g) => g.id === "websites")!.plans.map((p) => p.price)).toEqual(["AED 999", "AED 1,499", "AED 2,999"]);
  });

  it("the affordable website page quotes the US plan prices", () => {
    const page = seoPage("service", "affordable-website-design-usa");
    expect(page?.market).toBe("us");
    const text = JSON.stringify(page);
    for (const p of US_WEBSITE_PLANS) expect(text).toContain(p.price);
  });

  it("US pages show website prices in US dollars only, never the old converted figures", () => {
    for (const p of usPages("service").concat(usPages("guide"))) {
      const text = JSON.stringify(p);
      expect(text, p.slug).not.toMatch(/AED\s?\d/);
      expect(text, p.slug).not.toContain("Express Website");
    }
  });

  it("every search page has a unique address", () => {
    const keys = SEO_PAGES.map((p) => `${p.kind}/${p.slug}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
