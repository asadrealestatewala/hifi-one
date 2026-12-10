import { describe, expect, it } from "vitest";
import robots from "../../robots";
import { INDEXNOW_KEY } from "../../../lib/indexnow";
import { llmsTxt } from "./llms";
import { organizationJsonLd } from "./schema";
import { SEO_PAGES } from "./seo";
import { OFFICES, UK_WEBSITE_PLANS, US_WEBSITE_PLANS } from "./site";

describe("AI answer engine readiness", () => {
  it("llms.txt names the company, the offices, the US plans and the key pages, with links on this site only", () => {
    const t = llmsTxt();
    expect(t.startsWith("# HIFI Marketing & Technologies\n")).toBe(true);
    for (const o of OFFICES) expect(t).toContain(o.lines[0]);
    for (const p of US_WEBSITE_PLANS) expect(t).toContain(p.price);
    expect(t).toContain("https://hifimarketing.co/site/us");
    for (const p of UK_WEBSITE_PLANS) expect(t).toContain(p.price);
    expect(t).toContain("https://hifimarketing.co/site/uk");
    expect(t).toContain("Solutions");
    for (const m of t.matchAll(/\]\((https?:[^)]+)\)/g)) expect(m[1].startsWith("https://hifimarketing.co/")).toBe(true);
  });

  it("llms-full.txt lists every guide", () => {
    const t = llmsTxt(true);
    for (const g of SEO_PAGES.filter((p) => p.kind === "guide")) expect(t).toContain(g.h1);
  });

  it("robots lets search and AI crawlers read the public site and llms.txt, and keeps the ERP closed", () => {
    const r = robots();
    const rules = Array.isArray(r.rules) ? r.rules : [r.rules];
    const ai = rules.find((x) => Array.isArray(x.userAgent) && x.userAgent.includes("GPTBot"))!;
    for (const bot of ["GPTBot", "OAI-SearchBot", "PerplexityBot", "ClaudeBot", "Google-Extended"]) expect(ai.userAgent).toContain(bot);
    for (const rule of rules) {
      expect(rule.allow).toEqual(expect.arrayContaining(["/site", "/partners", "/llms.txt", `/${INDEXNOW_KEY}.txt`]));
      expect(rule.disallow).toBe("/");
    }
  });

  it("the company schema carries every office as an address", () => {
    const [org] = organizationJsonLd() as unknown as [{ address: { addressCountry: string }[] }];
    expect(org.address.map((a) => a.addressCountry).sort()).toEqual(["AE", "GB", "PK", "US"]);
  });
});
