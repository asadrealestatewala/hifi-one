# Automation, client service and growth (2026-10-17)

What was added in this round, how it works, who may use it, and what it does not do. Code wins over this file where they differ.
Left out on request: going live (hosting, domain, HTTPS) and email/WhatsApp/SMS notifications. Notifications are in-app only; every place that
would send a message says "not configured" or hands the person a link to copy.

## 1. Scheduled jobs (`src/lib/jobs.ts`)

| Key | What it does each day |
|---|---|
| `subscription_billing` | Draft invoices for retainers that are due, then tells finance to review and issue them |
| `commission_accrual` | Commissions for payments received (once per payment), then tells the approvers |
| `expiry_sweep` | Sent quotations past valid-until and active contracts past their end date become expired |
| `partner_certificates` | Emails partners 30, 7 and 1 day before a certificate of authorisation expires (with the refresher test link) and tells the Partner Managers |
| `project_weekly_digest` | Mondays from 09:00 company time: emails the owners (`dashboard.executive` and `projects.view_all`) every active project's health and last week's numbers, and each active client with an open project their progress, finished shared tasks, approvals waiting and requests (`src/lib/weekly-digest.ts`); once per person and client per week, with an in-app notice beside each email |
| `partner_academy_weekly` | Mondays only: emails everyone with `partners.manage` the Partner Academy summary of the last 7 days (once per week) |
| `invoice_reminders` | Weekly overdue reminder to finance and the client; heads-up to the client three days before the due date |
| `task_reminders` | Tasks due tomorrow and tasks that became overdue today |
| `monitoring_purge` | Workfolio screenshots and activity past the policy's retention |
| `document_expiry` | Vendor and employee documents expiring within 30 days, and ones already expired |
| `daily_report_missing` | Each morning, reminds anyone who missed yesterday's daily report and tells HR the count |
| `owner_daily_report` | Fifteen minutes after office close (`notBeforeClose` + `afterCloseMinutes: 15`, so 18:45 with the default calendar), emails everyone with `dashboard.executive` the day (template `owner_daily_report`): present of expected, late with clock-in and minutes, absent, on leave, out for work, tasks finished and late (past the deadline time), open task issues, reviews waiting, and who has not sent the daily report; plus one bell notice (`report.owner_daily`, dedupe per org and day) linking to the attendance report. Skipped when nobody was expected at work (`src/lib/owner-daily.ts`) |
| `end_of_day_report` | At 18:30 company time (`notBefore`), writes the day's `DayScorecard` rows, nudges people whose daily report is missing, and tells HR the end-of-day report is ready |

- **Idempotent.** One `JobRun` row per organization, job and day. A finished day is skipped ("Already ran today") unless forced. A partial unique index allows one `RUNNING` row per organization and job, so two schedulers cannot run the same job at once; a run stuck for more than 30 minutes is marked failed and may be retried. A failure in one job or organization never stops the others.
- **Three ways to run.** The Scheduled Jobs page (`/settings/jobs`, permission `jobs.run`) has Run now buttons and shows the last runs; `npm run jobs:run` for an operating-system scheduler; `POST /api/jobs/run` with `Authorization: Bearer <JOBS_TOKEN>` for a hosting platform's scheduler. The endpoint is off (404) unless `JOBS_TOKEN` is set to at least 24 characters, compares in constant time and rate limits wrong guesses.
- **Optional built-in scheduler.** Set `JOBS_AUTORUN=1` and the server checks every 15 minutes whether today's jobs have run and runs the missing ones (`src/instrumentation.ts`). Leave it off when an external scheduler is used.
- Not checked: a real unattended day on a server.

## 2. Client support and deliverable approvals

- **Support requests (`src/lib/support.ts`).** A client opens a request in the portal (`/portal/support`), staff work it in `/support` (permissions `support.view`, `support.manage`): assign, reply, mark waiting on client, resolve, reopen. The thread is one table; replies from staff are visible to the client, internal notes are not. Each side is notified of the other's reply (in-app). Clients see only their own requests, derived from the session.
- **Deliverables (`src/lib/deliverables.ts`).** Staff add a deliverable to a project and send it for approval (file or link plus notes). The client sees it under Approvals (`/portal/approvals`) and approves or asks for changes with a comment; each decision is kept with who and when, and the project team is notified. When changes are requested, editing the deliverable returns it to draft as a new version, and it must be sent again.

## 3. Website lead capture (`src/lib/lead-capture.ts`, `POST /api/leads/capture`)

- Staff create a **lead source** (`/settings/lead-sources`, `leadsources.manage`): a name, optional campaign, assignment (one person or round robin among chosen staff), and the websites allowed to use it. The key is shown **once** and only its hash is stored; it can be replaced at any time. The page gives a paste-in code snippet.
- The endpoint accepts JSON or a form with the key in `x-lead-key`. It checks the allowed websites (the `Origin` header), ignores a hidden honeypot field, limits submissions per address and per key, caps the size, de-duplicates by email or phone (a repeat adds an activity to the existing lead), assigns round robin under a row lock so simultaneous submissions rotate fairly, and stores the UTM fields and landing page. It gives the same answer for a new and a repeated lead so it cannot be used to look people up.
- Leads show their source; `/leads?source=<id>` filters by it.
- Where the visitor came from (`src/lib/search-attribution.ts`): the company website remembers the first referrer and page in the visitor's browser and sends them with the form; the lead gets the engine as `utmSource` (google, bing, chatgpt, perplexity, gemini, copilot, claude, social networks, other sites, or `direct`), the channel as `utmMedium` (organic, ai, social, referral, direct), the first page as `landingUrl`, and a country from the browser time zone when it belongs to one country. Real campaign tags win. The lead page shows "Found us via" and "First page".
- Not checked: a real website form, CORS behaviour in browsers other than by test.
- **Search growth** (`/sales/search`, `search.view`; `src/lib/search-growth.ts`, `src/lib/search-import.ts`): website leads live from the CRM by country (USA, UK, other) and by engine or channel; Clients won from search or AI answers with what was invoiced to them since they enquired; Google and Bing clicks, impressions, average Google position and top search terms; visits from AI assistants (Analytics source). Filters: all countries, USA, UK; 7, 28 or 90 days. The `search_import` job (07:00) replaces the last 10 days from Search Console and the Analytics Data API (plus the property ID), read either with a Google account connected by **Connect with Google** in Settings → Integrations (OAuth client saved as `GOOGLE_OAUTH_CLIENT`, read-only scopes, refresh token kept encrypted as `GOOGLE_SIGNIN`; used first when present) or with a service account (read-only scope) and Bing Webmaster Tools (API key); each service shows "Not connected" until its key is saved, and a failed import keeps the last good figures, records the reason (`SearchSync`) and tells whoever manages integrations. `search_weekly` emails everyone with `search.view` on Mondays at 09:00 (template `search_weekly_owner`, once per person per week).
- **Weekly search content and monthly AI check** (search growth Phase 4): the dashboard lists **content ideas** (`src/lib/search-opportunities.ts`): USA and UK searches seen 10+ times in 28 days outside the top 3 ("Improve the page" up to position 15, "New page" beyond) and pages that lost 2+ Google places against the 28 days before. A read-only feed `GET /api/search/feed` (Bearer token = integration key `SEARCH_FEED_TOKEN`; 404 when unset or wrong, rate limited) serves those ideas, top terms, service freshness and lead counts by first page (no names, contact details or money) to a weekly Claude scheduled run, which follows `.claude/skills/search-growth-weekly/SKILL.md` and opens one draft PR with 3 to 5 new or improved pages (`seo-data-weekly.ts`, `published`/`updated` dates). Once a month the same run asks the 20 `AI_CHECK_QUESTIONS` (`src/lib/ai-checks.ts`) with Claude web search and appends the result to `src/lib/ai-check-results.ts`; the dashboard's "Named in AI answers" card shows the latest month against the one before and says ChatGPT, Perplexity and Gemini are not asked directly.

## 3a. Discovery call invites (`src/lib/discovery.ts`, `src/lib/discovery-time.ts`)

- **Settings** (`/leads/discovery/settings`, `leadsources.manage`, audited): on or off (off by default), the host shown to Clients (name, title, photo; default Sarah Khan, Co-Founder), the Hifi One account that takes the calls, the sending mailbox, the daily email cap (30), past leads window (90 days), days shown ahead (10), lunch start, the Client's earliest and latest local time (08:00 to 20:00), nudge days (2,5) and the stage a booked lead moves to.
- **Invites:** a new lead from the website contact form is queued (`submitContact`); staff can invite or stop any lead with an email from its page. When first switched on, open website leads of the last 90 days are queued once. `runDiscovery` (every 5 minutes in `instrumentation.ts`, `DISCOVERY_AUTORUN=0` stops it; also `/api/jobs/run?only=discovery`) sends reminders, then new invites before past ones, then nudges, all under the daily cap. No invite for won, lost, converted or suppressed leads; three failed sends stop it.
- **Booking page** `/site/book/<token>` (public, read-only, noindex): host panel, 15 or 30 minutes, the Client's time zone, days and times; booking posts to `/api/site/discovery/book/<token>` (same-site, rate limited) which re-checks the slot in a transaction, locks the host, creates a `Meeting` (purpose DISCOVERY, guest link `/join/<token>`), logs an appointment, moves the lead forward (never back) and assigns the host if nobody had it. Change time and cancel work from the same page.
- **Tracking:** `/api/site/discovery/o/<token>` (1x1 image: opened), `/c/<token>` (click, then the booking page), `/u/<token>` (unsubscribe, adds a suppression). A reply to the invite stops nudges. "Opened" is a hint only (Apple Mail loads images by itself); clicks and bookings are reliable.
- **Who is the host:** the lead's salesperson, else the account in Settings, else the first person with `crm.view_all`.
- **Screens:** `/leads/discovery` (`crm.view`, agents see their own leads): funnel figures, filters, outcome buttons (attended, no-show, cancel; `crm.edit`). The lead page has a Discovery call panel.
- Not checked: real mail delivery, the page in a browser.

## 3b. One-off queued emails (`src/lib/queued-mail.ts`)

- A `QueuedEmail` row (sending mailbox, recipient, optional sender name, subject, text, optional internal notice address, unique `dedupeKey`, `sendAfter`) is sent by `runQueuedEmails`, every minute from `instrumentation.ts` (`QUEUED_MAIL_AUTORUN=0` stops it). Rows are added by a data migration for now; there is no screen.
- Sends once: the row is claimed (QUEUED to SENDING) before the provider is called; a row the provider accepted is never sent again; a row is SKIPPED when the mailbox already holds a sent message with the same subject to the same address. A failure goes back to the queue and is tried at most 3 times, 5 minutes apart. The copy lands in the mailbox's Sent folder through `sendEmail`. The notice address gets "Sent: <subject>" (or "Not sent: ...") once.
- First use: a lead's demo invitation from hello@, 2026-12-27 (migration `20261227210000_queued_email`; contact details base64 there so they are not readable in the repository).

## 4. Campaign performance and client reports (`src/lib/campaign-performance.ts`)

- Spend is entered by hand on the campaign page (date, platform, amount and currency, optional impressions, clicks, results). **No advertising account is connected** and the screen says so.
- Figures per currency, never mixed: spend, leads, won leads, conversion, cost per lead, cost per win, won deal value, return on spend, click-through rate. Leads and wins come from the CRM.
- Reports: `campaign` (internal, with spend) and `campaign_client` (for the client: leads and results only, never spend, budget, or cost), as CSV and PDF through `/reports/download?report=campaign&campaign=<id>`.

## 5. Agreements with electronic signature (`src/lib/agreements.ts`)

- **Templates** (kind, name, text with placeholders `{{company_name}} {{client_name}} {{vendor_name}} {{date}} {{signer_name}} {{amount}} {{start_date}} {{end_date}}`); unknown placeholders are rejected.
- **Agreement** (`AGR-0001`…) for one client or one vendor, from a template or typed text; editable only as a draft. Anything left in `{{braces}}` blocks sending.
- **Send** freezes the text, stores its SHA-256, and issues a one-time link (`/sign/<token>`, 14 days). Only the hash of the token is stored; the link is shown once and the person copies it (email is not connected). Issuing a new link kills the old one.
- **Signing** needs no account: read, tick the box, type the full name, optionally draw a signature (PNG, validated). It records the time, network address, browser and the fingerprint of the text; the link dies with the first signature, even when two people submit at once. If the stored text no longer matches the fingerprint it refuses. The signer can instead decline with a reason. The creator is notified either way.
- The PDF (`/agreements/<id>/pdf`) carries the text and, once signed, the signature record. This is a **simple electronic signature**: it shows who held the link and what they agreed to, not their legal identity. Whether it is enough for a given contract is a legal question for the business.
- Permissions: `contracts.view` to read and download, `contracts.manage` to write, send and void. The older Contracts page (dates, value, renewal) is unchanged.
- **Vendor documents.** A Documents tab on the vendor page and a Documents page in the vendor portal, using the shared files service (owner type `VENDOR_DOC`, category and expiry). The vendor's own people may add and see them; staff see them with `vendors.view` and manage with `vendors.manage`. The `document_expiry` job warns about expiring ones.

## 6. Safety and quality

- **Virus scanning (`src/lib/virus-scan.ts`).** With `CLAMAV_HOST` (and optional `CLAMAV_PORT`, default 3310) set, every upload is streamed to a ClamAV daemon before it is stored: infected files are refused and nothing is saved, and if the daemon cannot be reached the upload is refused rather than stored unchecked. Clean files are marked `CLEAN` and show "virus-checked". With no daemon configured, files are saved as `UNSCANNED` and the screen says "not virus-scanned". Tested against a fake daemon speaking the real protocol; **not tested against a real ClamAV**.
- **Headers.** Added `X-Permitted-Cross-Domain-Policies`, `X-DNS-Prefetch-Control`; signing pages are never cached or indexed (`no-store`, `noindex`).
- **Smoke checks.** `node scripts/smoke-prod.mjs <url> [--dev]` now also checks the jobs endpoint, lead capture, a made-up signing link, and that the new staff and portal pages send a signed-out visitor to sign-in.
- **Backups.** Uploaded files and the database are separate: back up both (`docs/DEPLOYMENT.md`). The signed agreements, lead sources and job history are in the database.

## 7. Smaller wins

- **One search (Ctrl K / Cmd K, the top-bar box, or the search icon on phones)** opens the same finder. "Go to" lists every screen the person may open, including each tab inside a menu entry (screen groups), the fifteen Settings screens, the My day screens and in-page tabs (Projects → Tasks, each financial report), with the path to it ("People & HR → Staff activity → Attendance"). Everyday words find screens too (`GO_TO_WORDS` in `src/lib/go-to.ts`: "holidays" → Working calendar, "salary" → Payroll). Then Create actions, then the top three records of each kind as you type (`searchRecordsAction`, the same scoped `searchAll` as the Search page), then "See all results". The list is built on the server from the menu's permission rules, so it never offers a screen the person could not open. The Search page shows the same "Go to" section above records.
- **Sortable columns** (`SortTh`, `src/lib/sort.ts`) on clients, invoices and leads. The address names the column; only whitelisted columns are accepted; `id` is the tiebreak so paging is stable; empty values sort last.
- **Saved views** (`src/lib/saved-views.ts`) for clients and invoices: a named set of filters and sort, personal, ten per list, kept in `UserPreference`. A view stores only whitelisted filters and never grants access.
- **Project timeline** (`src/lib/project-timeline.ts`): a Gantt-style bar per task from creation to due date, the milestone dates, the deadline and today's line. Tasks with no due date are listed apart.
- **Time review.** A manager (`projects.manage`) approves or rejects logged time with a reason, never their own; the person is notified; approved time can only be removed by a manager. This is a review step: project profitability still counts every entry.

## New permissions

`jobs.run`, `support.view`, `support.manage`, `leadsources.manage` (88 permissions in total; see `docs/ROLES.md`). Agreements reuse `contracts.view` and `contracts.manage`.

## New environment variables

| Name | Purpose |
|---|---|
| `JOBS_TOKEN` | Enables `POST /api/jobs/run` (at least 24 characters) |
| `TASK_CLOCK_AUTORUN` | `0` stops the one-minute task deadline alerts and review escalations (on by default; see `src/lib/task-clock.ts` and `src/lib/task-review.ts`) |
| `DISCOVERY_AUTORUN` | `0` stops the five-minute discovery call sender and reminders (on by default; nothing is sent until switched on in Settings) |
| `QUEUED_MAIL_AUTORUN` | `0` stops the one-minute sender of one-off queued emails (on by default; see `src/lib/queued-mail.ts`) |
| `JOBS_AUTORUN` | `1` starts the in-process scheduler (checks every 15 minutes) |
| `CLAMAV_HOST`, `CLAMAV_PORT` | Turns on virus scanning of uploads |
| `GOOGLE_SERVICE_ACCOUNT_JSON`, `GA4_PROPERTY_ID`, `BING_WEBMASTER_API_KEY` | Fallbacks for the Search growth keys normally saved in Settings → Integrations |
| `SEARCH_CONSOLE_SITE`, `BING_SITE_URL` | The Search Console property (default `sc-domain:hifimarketing.co`) and the Bing site (default `https://hifimarketing.co/`) |

## Verified and not verified

Verified: `tsc`, `eslint`, the whole vitest suite (every new rule has a test, including denied access), the guard test over every new page, action and route. Not verified: real SMTP/WhatsApp (left out), real ClamAV, a real website form, screens in other browsers or on a phone, drawing a signature with a touch screen, an unattended scheduled day.
