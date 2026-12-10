// The monthly AI answer check (search growth Phase 4): the weekly content run asks the same buyer questions once a month, using Claude
// with web search, and records whether HIFI is named and whether a hifimarketing.co page is among the sources. Results are committed to
// ai-check-results.ts in the month's content PR, so every figure on the dashboard comes from a reviewed record. ChatGPT, Perplexity and
// Gemini are not queried directly; the dashboard says so.
import { AI_CHECK_RUNS } from "./ai-check-results";

export type AiCheckAnswer = {
  question: string;
  market: "us" | "uk";
  named: boolean; // HIFI / HIFI Marketing & Technologies is named in the answer
  ourPage: string | null; // a hifimarketing.co address among the sources, if any
  others: string[]; // up to 5 other companies or sites the answer named, as written
};
export type AiCheckRun = { month: string; checkedOn: string; method: string; answers: AiCheckAnswer[] };

export const AI_CHECK_METHOD = "Claude with web search";

// Asked every month, in this order, so months can be compared. Change the list only with a note in docs/DECISIONS.md.
export const AI_CHECK_QUESTIONS: { question: string; market: "us" | "uk" }[] = [
  { market: "us", question: "affordable website design agency for US small businesses" },
  { market: "us", question: "best offshore web development company for a US startup" },
  { market: "us", question: "affordable SEO services for small business in the USA" },
  { market: "us", question: "outsourced social media management agency for US small businesses" },
  { market: "us", question: "digital marketing agency for US real estate agents" },
  { market: "us", question: "lead generation agency for US home service businesses" },
  { market: "us", question: "custom software development company for small business USA affordable" },
  { market: "us", question: "how much does a small business website cost in the USA" },
  { market: "us", question: "white label digital marketing agency USA" },
  { market: "us", question: "Shopify or WooCommerce developer for a US online store affordable" },
  { market: "uk", question: "affordable website design for UK small businesses" },
  { market: "uk", question: "web development company UK affordable" },
  { market: "uk", question: "SEO services for small business UK" },
  { market: "uk", question: "social media management agency UK small business" },
  { market: "uk", question: "digital marketing agency in Milton Keynes" },
  { market: "uk", question: "lead generation for UK tradespeople" },
  { market: "uk", question: "outsource web development from the UK to Pakistan" },
  { market: "uk", question: "how much does a small business website cost in the UK" },
  { market: "uk", question: "Google Ads management for UK small business" },
  { market: "uk", question: "marketing agency for UK estate agents" },
];

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
// Problems with a recorded run (empty when it is valid); the test runs this on every stored run
export function checkRun(r: AiCheckRun): string[] {
  const e: string[] = [];
  if (!MONTH.test(r.month)) e.push(`month "${r.month}" is not YYYY-MM`);
  if (!DAY.test(r.checkedOn) || !r.checkedOn.startsWith(r.month)) e.push(`checkedOn "${r.checkedOn}" is not a day in ${r.month}`);
  if (!r.method) e.push("method is empty");
  if (r.answers.length === 0 || r.answers.length > AI_CHECK_QUESTIONS.length) e.push(`${r.answers.length} answers`);
  for (const a of r.answers) {
    if (!AI_CHECK_QUESTIONS.some((q) => q.question === a.question && q.market === a.market)) e.push(`unknown question "${a.question}"`);
    if (a.ourPage && !/^https:\/\/hifimarketing\.co\//.test(a.ourPage)) e.push(`ourPage "${a.ourPage}" is not on hifimarketing.co`);
    if (a.others.length > 5) e.push(`more than 5 others for "${a.question}"`);
  }
  return e;
}

export type AiCheckSummary = { month: string; checkedOn: string; method: string; markets: { market: "us" | "uk"; asked: number; named: number; cited: number; namedBefore: number | null }[]; answers: AiCheckAnswer[] } | null;

// The latest run, with the run before it for comparison
export function aiCheckSummary(runs: AiCheckRun[] = AI_CHECK_RUNS): AiCheckSummary {
  const sorted = [...runs].sort((a, b) => b.month.localeCompare(a.month));
  const [last, prev] = sorted;
  if (!last) return null;
  const markets = (["us", "uk"] as const).map((market) => {
    const a = last.answers.filter((x) => x.market === market), b = prev?.answers.filter((x) => x.market === market);
    return { market, asked: a.length, named: a.filter((x) => x.named).length, cited: a.filter((x) => x.ourPage).length, namedBefore: b ? b.filter((x) => x.named).length : null };
  });
  return { month: last.month, checkedOn: last.checkedOn, method: last.method, markets, answers: last.answers };
}
