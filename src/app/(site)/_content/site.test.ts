import { describe, expect, it } from "vitest";
import { PLAN_GROUPS, UK_WEBSITE_PLANS, US_WEBSITE_PLANS } from "./site";
import { SEO_PAGES, counterpart, seoHref, seoPage, ukPages, usPages } from "./seo";
import { UK_ALTERNATES } from "./seo-data-uk";
import { SEO_DATA_WEEKLY } from "./seo-data-weekly";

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

  it("UK plans are the £119 / 479 / 799 / 1,599 set Asad chose, all one-time", () => {
    expect(UK_WEBSITE_PLANS.map((p) => [p.name, p.price])).toEqual([
      ["Starter Website", "£119"],
      ["Business Website", "£479"],
      ["Professional Website", "£799"],
      ["Premium Website", "£1,599"],
    ]);
    expect(UK_WEBSITE_PLANS.every((p) => p.note === "One-time")).toBe(true);
  });

  it("the affordable UK page quotes every UK plan price", () => {
    const page = seoPage("service", "affordable-website-design-uk");
    expect(page?.market).toBe("uk");
    const text = JSON.stringify(page);
    for (const p of UK_WEBSITE_PLANS) expect(text).toContain(p.price);
  });

  it("UK pages show prices in pounds only, and only the four plan prices", () => {
    const pages = ukPages("service").concat(ukPages("guide"));
    expect(pages.length).toBeGreaterThanOrEqual(20);
    const allowed = new Set(UK_WEBSITE_PLANS.map((p) => p.price));
    for (const p of pages) {
      const text = JSON.stringify(p);
      expect(text, p.slug).not.toMatch(/AED\s?\d|US\$|\$\d|PKR/);
      for (const m of text.match(/£\d{1,3}(?:,\d{3})*/g) ?? []) expect(allowed.has(m), `${p.slug}: ${m}`).toBe(true);
    }
  });

  it("every UK and US twin points at the other, so hreflang works both ways", () => {
    expect(UK_ALTERNATES.length).toBeGreaterThan(0);
    for (const [uk, us] of UK_ALTERNATES) {
      const ukPage = SEO_PAGES.find((p) => p.slug === uk && p.market === "uk");
      expect(ukPage, uk).toBeDefined();
      const usPage = counterpart(ukPage!);
      expect(usPage?.slug, uk).toBe(us);
      expect(usPage?.market).toBe("us");
      expect(counterpart(usPage!)?.slug).toBe(uk);
      expect(seoHref(usPage!).split("/")[2]).toBe(seoHref(ukPage!).split("/")[2]);
    }
  });

  it("weekly pages name their country, carry real dates and use only that country's plan prices", () => {
    const today = new Date().toISOString().slice(0, 10);
    for (const p of SEO_DATA_WEEKLY) {
      expect(p.market, p.slug).not.toBeNull();
      expect(p.published, p.slug).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(p.published! <= today, p.slug).toBe(true);
      if (p.updated) expect(p.updated >= p.published!, p.slug).toBe(true);
      expect(p.slug, p.slug).toMatch(p.market === "uk" ? /-uk$/ : /-usa$/);
      const text = JSON.stringify(p);
      const allowed = new Set((p.market === "uk" ? UK_WEBSITE_PLANS : US_WEBSITE_PLANS).map((x) => x.price));
      for (const m of text.match(/(?:£|US\$)\d{1,3}(?:,\d{3})*/g) ?? []) expect(allowed.has(m), `${p.slug}: ${m}`).toBe(true);
      expect(text, p.slug).not.toMatch(/AED\s?\d|PKR/);
    }
  });
});

describe("client testimonials", () => {
  it("Sam Yuan's quote is word for word from his message, with his title and photo", async () => {
    const { TESTIMONIALS } = await import("./site");
    const sam = TESTIMONIALS.find((t) => t.name === "Mr. Sam Yuan");
    expect(sam?.quote).toBe("I have to say you guys are absolutely amazing \u{1F31F}");
    expect(sam?.role).toBe("Overseas Marketing Manager");
    expect(sam?.company).toBe("YADEA Global");
    expect(sam?.photo.src).toMatch(/^\/site\/images\//);
  });
});
