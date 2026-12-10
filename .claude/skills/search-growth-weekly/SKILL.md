---
name: search-growth-weekly
description: Weekly search content run for hifimarketing.co (search growth Phase 4). Use when the scheduled weekly run starts, or when asked to write this week's search pages or run the monthly AI answer check.
---

# Weekly search content run

Goal: each week, write or improve 3 to 5 public website pages that target searches people in the **USA and UK** already make, and once a
month record how AI answers name HIFI. Everything arrives as **one draft PR** for Asad to review. Never merge it yourself.

Read `CLAUDE.md` and `.claude/rules/` first. The content rules below never bend.

## 1. Get this week's data

```bash
curl -sS -H "Authorization: Bearer $HIFI_SEARCH_FEED_TOKEN" https://hifimarketing.co/api/search/feed
```

- `opportunities.markets.us|uk.ideas`: searches seen 10+ times in 28 days, not in the top 3. `action: "new_page"` (position over 15) means
  a page written for that search could rank; `"strengthen"` (position 4 to 15) means improve the page that already ranks.
- `opportunities.markets.us|uk.slipping`: pages that lost 2+ places. Refresh them.
- `leadPages`: which first pages brought leads in 90 days (counts only). Pages that win leads are the model to follow.
- `topQueries`, `sync`: context and freshness. If a service shows an error, mention it in the PR body.

If `HIFI_SEARCH_FEED_TOKEN` is not set, the feed answers 404, or `opportunities.hasData` is false: say so in the PR body, and pick from the
backlog at the end of this file instead. Do not invent search volumes or positions.

## 2. Choose 3 to 5 items

Order: slipping pages that bring leads, then `strengthen` ideas, then `new_page` ideas, alternating USA and UK. Skip an idea when:
- an existing page already targets it (search `src/app/(site)/_content/seo-data*.ts` for the words in `h1`, `metaTitle`, `keywords`);
  improve that page instead;
- it is about something HIFI does not offer, a job search, a free tool, a competitor's brand or a place outside the USA and UK;
- it would need facts, figures or prices we do not have.

## 3. Write

Pages are data in `src/app/(site)/_content/`; the type is `SeoPage` in `seo.ts` and the renderer is `SeoArticle.tsx`.

- **New page**: append to `SEO_DATA_WEEKLY` in `seo-data-weekly.ts` with `market: "us"` or `"uk"`, `solution: null` (or a Solution id
  when it is about one), `published: "<today YYYY-MM-DD>"`, kind `service` or `guide`, a unique lower-case hyphenated slug ending in `-usa`
  or `-uk`. Follow the shape of an existing page in the same market: answer-first `intro` (the first two sentences answer the search),
  4 to 6 sections, 3 or 4 FAQs, a CTA, 4 or 5 keywords, metaTitle under 70 characters ending `| HIFI`, metaDescription under 160.
- **Improve or refresh**: edit the page where it lives (`seo-data.ts`, `seo-data-uk.ts` or `seo-data-weekly.ts`), keep its slug, add the
  missing answer or section, and set `updated: "<today>"`.
- If a new UK page has a US twin (or the reverse), add the pair to `UK_ALTERNATES` in `seo-data-uk.ts`.

Content rules:
- Say "Solution(s)", never "product"; buyers are "Clients", not "customers" when we mean our Clients.
- USA pages: American English, prices only from `US_WEBSITE_PLANS` (US$150 / 599 / 999 / 1,999). UK pages: British English, prices only
  from `UK_WEBSITE_PLANS` (£119 / 479 / 799 / 1,599). Anything else is "quoted to your scope". No AED or PKR on market pages. No VAT claims.
- No invented statistics, results, reviews, testimonials, awards, client names or case studies. No offices that do not exist: the real
  addresses are `OFFICES` in `site.ts` (UK: Milton Keynes). Delivery is by the team in Pakistan; say so plainly when relevant.
- Legal, tax or regulatory topics: general information only, say it is not legal advice, point to the official body (ICO, HMRC, FTC, IRS).
- Never copy text from other websites.

## 4. Monthly AI answer check (first run of each month)

If `AI_CHECK_RUNS` in `src/lib/ai-check-results.ts` has no entry for the current month (YYYY-MM):
- For each of the 20 `AI_CHECK_QUESTIONS` in `src/lib/ai-checks.ts`, in order, search the web for the question and write the short answer a
  buyer would get from those results. Record `named` (HIFI or HIFI Marketing & Technologies appears in your answer), `ourPage` (a
  `https://hifimarketing.co/...` address among the results you used, or null) and `others` (up to 5 companies or sites the answer names).
- Append one run: `{ month, checkedOn: today, method: AI_CHECK_METHOD, answers }`. Never edit a past month.
- Do not claim ChatGPT, Perplexity or Gemini were asked; they were not.

## 5. Check

```bash
NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit && git checkout tsconfig.tsbuildinfo
npx eslint "src/app/(site)" src/lib/ai-checks.ts src/lib/ai-check-results.ts
npx vitest run "src/app/(site)" src/lib/search-opportunities.test.ts
```

The tests check prices per market, unique addresses, hreflang pairs and the AI check records. Fix failures; never weaken a test.

## 6. Open the PR

- Branch `content/weekly-<today>` from `origin/main`; one commit.
- Draft PR titled `Weekly search content <today>`, body starting with the attribution lines your session gives, then: each page (new or
  improved), its address, the search and country it targets with the feed's figures, and why; the AI check summary when one ran (named in
  X of 10 USA and Y of 10 UK answers); anything the feed reported as broken.
- Assign `asadrealestatewala`. Do not merge, do not request changes outside these files, do not push to main.
- If nothing is worth writing this week, open no PR and say why in the run's final message.

## Backlog (use only when the feed has no data)

USA: web design for US contractors; SEO for US dentists; how long SEO takes for a small business; website maintenance plans explained;
Google Business Profile for US service-area businesses; outsourcing social media for US small businesses.
UK: web design for UK cafés and restaurants; SEO for UK solicitors (general, not legal advice); Shopify vs WooCommerce for UK shops;
website redesign checklist UK; Local Services Ads vs Google Ads for UK trades; lead generation for UK accountants.
