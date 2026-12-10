import { describe, expect, it } from "vitest";
import { bingDate, explain, keepTerms, windowDates } from "./search-import";
import { leadChannel, marketOf, visitChannel } from "./search-growth";

describe("search import rules", () => {
  it("re-imports the last 10 days, because Google finalises its figures late", () => {
    expect(windowDates("2026-12-10")).toEqual({ start: "2026-11-30", end: "2026-12-10" });
  });
  it("keeps every term with a click and the most-seen ones per day", () => {
    const rows = [["d1", "a", 0, 50], ["d1", "b", 2, 5], ["d1", "c", 0, 1], ["d2", "a", 0, 9]].map(([d, t, c, i]) => ({ keys: [d as string, t as string], clicks: c as number, impressions: i as number, position: 1 }));
    expect(keepTerms(rows, 1).map((r) => `${r.keys[0]}:${r.keys[1]}`)).toEqual(["d1:b", "d2:a"]);
  });
  it("reads Bing's date format", () => {
    expect(bingDate("/Date(1796774400000)/")).toBe("2026-12-09");
    expect(bingDate("/Date(1796774400000-0800)/")).toBe("2026-12-09");
    expect(bingDate("nonsense")).toBeNull();
  });
  it("explains refusals in plain words without echoing secrets", () => {
    expect(explain(403, "{}", "Analytics")).toMatch(/Viewer/);
    expect(explain(400, '{"error":"invalid_grant","error_description":"Invalid JWT"}', "Search Console")).toMatch(/new JSON key/);
    expect(explain(500, "<html>boom</html>", "Bing")).toBe("Bing answered 500");
  });
  it("sorts leads and visits into channels and markets", () => {
    expect(leadChannel("chatgpt", "ai")).toBe("ai");
    expect(leadChannel("google", "cpc")).toBe("campaign");
    expect(leadChannel(null, null)).toBe("unknown");
    expect(visitChannel("perplexity.ai", "referral")).toBe("ai");
    expect(visitChannel("google", "organic")).toBe("search");
    expect(visitChannel("(direct)", "(none)")).toBe("direct");
    expect(marketOf("United Kingdom")).toBe("uk");
    expect(marketOf("usa")).toBe("us");
    expect(marketOf("Pakistan")).toBeNull();
  });
});
