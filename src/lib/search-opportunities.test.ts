import { describe, expect, it } from "vitest";
import { contentIdeas, slippingPages } from "./search-opportunities";
import { AI_CHECK_QUESTIONS, aiCheckSummary, checkRun, type AiCheckRun } from "./ai-checks";
import { AI_CHECK_RUNS } from "./ai-check-results";

const row = (term: string, impressions: number, position: number, clicks = 0) => ({ term, impressions, position, clicks });

describe("content ideas", () => {
  it("keeps searches seen at least 10 times outside the top 3, weighting position by impressions across days", () => {
    const ideas = contentIdeas([row("web design uk", 6, 8), row("web design uk", 6, 12), row("hifi marketing", 50, 1.2, 9), row("rare term", 4, 20), row("seo for trades", 30, 22)]);
    expect(ideas.map((i) => i.term)).toEqual(["seo for trades", "web design uk"]);
    expect(ideas[1]).toMatchObject({ impressions: 12, position: 10, action: "strengthen" });
    expect(ideas[0].action).toBe("new_page");
  });

  it("finds pages that lost two places or more, ignoring thin pages and pages with no earlier figures", () => {
    const now = [row("https://hifimarketing.co/site/uk", 40, 9), row("https://hifimarketing.co/site/us", 40, 6), row("https://hifimarketing.co/site/new", 40, 20), row("https://hifimarketing.co/site/thin", 5, 30)];
    const before = [row("https://hifimarketing.co/site/uk", 40, 5), row("https://hifimarketing.co/site/us", 40, 5), row("https://hifimarketing.co/site/thin", 5, 3)];
    expect(slippingPages(now, before)).toEqual([{ path: "/site/uk", positionNow: 9, positionBefore: 5, clicksNow: 0, clicksBefore: 0, impressions: 40 }]);
  });
});

describe("monthly AI answer check", () => {
  const run = (month: string, named: number): AiCheckRun => ({ month, checkedOn: `${month}-14`, method: "Claude with web search", answers: AI_CHECK_QUESTIONS.map((q, i) => ({ ...q, named: i < named, ourPage: i === 0 ? "https://hifimarketing.co/site/uk" : null, others: ["Example Agency"] })) });

  it("asks 10 US and 10 UK questions, none repeated", () => {
    expect(AI_CHECK_QUESTIONS.filter((q) => q.market === "us")).toHaveLength(10);
    expect(AI_CHECK_QUESTIONS.filter((q) => q.market === "uk")).toHaveLength(10);
    expect(new Set(AI_CHECK_QUESTIONS.map((q) => q.question)).size).toBe(20);
  });

  it("every stored run is valid", () => {
    for (const r of AI_CHECK_RUNS) expect(checkRun(r), r.month).toEqual([]);
    expect(new Set(AI_CHECK_RUNS.map((r) => r.month)).size).toBe(AI_CHECK_RUNS.length);
  });

  it("rejects a run with an unknown question, a page on another site or a date outside its month", () => {
    const bad = run("2027-01", 2);
    bad.checkedOn = "2027-02-01";
    bad.answers[0] = { ...bad.answers[0], ourPage: "https://example.com/x" };
    bad.answers[1] = { ...bad.answers[1], question: "made up" };
    expect(checkRun(bad)).toHaveLength(3);
  });

  it("summarises the latest month per country against the month before, and is empty with no runs", () => {
    expect(aiCheckSummary([])).toBeNull();
    const s = aiCheckSummary([run("2027-01", 3), run("2027-02", 12)])!;
    expect(s.month).toBe("2027-02");
    expect(s.markets).toEqual([{ market: "us", asked: 10, named: 10, cited: 1, namedBefore: 3 }, { market: "uk", asked: 10, named: 2, cited: 0, namedBefore: 0 }]);
  });
});
