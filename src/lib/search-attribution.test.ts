import { describe, expect, it } from "vitest";
import { attributeLead, countryFromTimeZone, describeSource, engineFor } from "./search-attribution";

describe("search attribution", () => {
  it("names AI answer engines, search engines and social networks from the referrer", () => {
    expect(engineFor("https://chatgpt.com/")?.key).toBe("chatgpt");
    expect(engineFor("https://www.perplexity.ai/search/abc")).toMatchObject({ key: "perplexity", channel: "ai" });
    expect(engineFor("https://gemini.google.com/app")).toMatchObject({ key: "gemini", channel: "ai" });
    expect(engineFor("https://www.google.co.uk/")).toMatchObject({ key: "google", channel: "organic" });
    expect(engineFor("https://www.bing.com/search?q=x")).toMatchObject({ key: "bing", channel: "organic" });
    expect(engineFor("https://l.instagram.com/")).toMatchObject({ channel: "social" });
    expect(engineFor("https://clutch.co/profile/x")).toMatchObject({ key: "clutch.co", channel: "referral" });
    expect(engineFor("chatgpt.com")?.key).toBe("chatgpt");
    expect(engineFor("perplexity")?.key).toBe("perplexity");
  });

  it("ignores our own site and empty referrers", () => {
    expect(engineFor("https://hifimarketing.co/site/us")).toBeNull();
    expect(engineFor("")).toBeNull();
    expect(engineFor("not a url at all ::")).toBeNull();
  });

  it("maps only single-country time zones to a country", () => {
    expect(countryFromTimeZone("America/New_York")).toBe("United States");
    expect(countryFromTimeZone("America/Indiana/Knox")).toBe("United States");
    expect(countryFromTimeZone("Europe/London")).toBe("United Kingdom");
    expect(countryFromTimeZone("Asia/Karachi")).toBe("Pakistan");
    expect(countryFromTimeZone("America/Mexico_City")).toBeNull();
    expect(countryFromTimeZone("<script>")).toBeNull();
  });

  it("credits the first referrer over the site's own button tags, and keeps the page as the campaign", () => {
    const a = attributeLead({ utm_source: "website", utm_medium: "guide", utm_campaign: "affordable-website-design-usa", page_url: "https://hifimarketing.co/site/contact?x=1", first_referrer: "https://chatgpt.com/", first_landing_url: "https://hifimarketing.co/site/us", timezone: "America/Chicago" });
    expect(a).toMatchObject({ utmSource: "chatgpt", utmMedium: "ai", utmCampaign: "affordable-website-design-usa", landingUrl: "https://hifimarketing.co/site/us", country: "United States", timezone: "America/Chicago" });
    expect(a.summary).toContain("ChatGPT (AI answer)");
    expect(a.summary).toContain("First page: /site/us");
  });

  it("keeps real campaign tags, from the form page or from the first visit", () => {
    expect(attributeLead({ utm_source: "google", utm_medium: "cpc", utm_campaign: "spring" })).toMatchObject({ utmSource: "google", utmMedium: "cpc", utmCampaign: "spring" });
    expect(attributeLead({ utm_source: "website", first_utm_source: "newsletter", first_utm_medium: "email", first_utm_campaign: "dec", first_referrer: "https://www.google.com/" })).toMatchObject({ utmSource: "newsletter", utmMedium: "email", utmCampaign: "dec" });
    expect(attributeLead({ first_utm_source: "chatgpt.com" })).toMatchObject({ utmSource: "chatgpt.com", utmMedium: "ai" });
  });

  it("records a direct visit, rejects unsafe links and prefers a typed country", () => {
    const a = attributeLead({ page_url: "javascript:alert(1)", first_landing_url: "data:text/html,x", country: "Canada", timezone: "Europe/London" });
    expect(a).toMatchObject({ utmSource: "direct", utmMedium: "direct", landingUrl: null, country: "Canada" });
  });

  it("describes stored sources in plain words", () => {
    expect(describeSource("chatgpt", "ai")).toBe("ChatGPT, AI answer");
    expect(describeSource("google", "organic")).toBe("Google, search");
    expect(describeSource("direct", "direct")).toContain("Direct visit");
    expect(describeSource(null, null)).toBeNull();
  });
});
