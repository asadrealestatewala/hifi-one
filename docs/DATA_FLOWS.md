# Data flows

How data moves between modules. Entities, canonical records and constraints are in `docs/DATA_MODEL.md`; this file covers ownership of each fact, the workflows that cross modules, and the contracts every change must keep. Verified against `src/lib` on 2026-10-13; "gap" lines are confirmed absences.

## Ownership: one writer per fact

| Fact | Owner (only place that writes it) | Readers |
|---|---|---|
| Person or company identity | `Contact` via `src/lib/crm-contacts.ts` (sync pushes name, email, phone, place to linked lead and client) | CRM, clients, meetings, search |
| Sales stage and follow-ups | `Lead` via `src/lib/leads.ts`, `crm.ts` | pipeline, smart lists, leads report, dashboard |
| Paying customer | `Client` (created or linked by `convertLead`, `src/lib/conversion.ts`) | quotes, invoices, subscriptions, contracts, projects, portal |
| Money | `JournalEntry`/`JournalLine`, only through `postJournal` (`src/lib/accounting.ts:28`) with an idempotency key | ledger, reports, statements, dashboard finance tab |
| Invoice balance | `Invoice.amountPaid`, `creditedAmount` updated inside the same transaction as the journal (`recordPayment`, `issueCreditNote`, `writeOffInvoice`) | invoices list, statements, portal, aging |
| Worked time | `AttendanceRecord` + `BreakRecord` (`src/lib/hr.ts`); project time is `TimeEntry` (`project-finance.ts`) | payroll, monitoring reports, profitability |
| Project progress | derived from top-level tasks (`task-rules.ts`), never typed | projects list, portal |
| Content state | `ContentItem` + `ContentVersion` + `ContentEvent` (`src/lib/content.ts`) | calendar, portal approvals |
| Dashboard numbers | the same loaders as the reports (`dashboard-home.ts`) | home dashboard |
| Staff record, sign-in identity | `src/lib/staff.ts` (`User` + `EmployeeProfile`) | directory, sign-in, assignments, payroll |
| Campaign, its team, clients and project links | `src/lib/campaigns.ts` | campaigns, My tasks, staff directory filter, projects, leads, dashboard |
| Clocked time (how long somebody was at work) | `AttendanceRecord` + `BreakRecord` via `workedMinutes` in `src/lib/hr-rules.ts` | My attendance, My day, Staff attendance, Staff daily reports, End-of-day report, Scorecards, My team, Team time tracking (`monitoring.ts` reads it, keeps no copy), the workforce report |
| When the company works: office hours, lunch, lateness grace, working weekdays, public holidays | `WorkingCalendar` + `PublicHoliday` via `src/lib/working-calendar.ts` (Company settings -> Working calendar) | leave (`hr.ts`), daily reports (`daily-reports.ts`), scorecards and the end-of-day report (`scorecards.ts`), the sales quest streak (`crm-contacts.ts`), payroll unpaid days (`payroll-rules.ts`), the scheduled reminders (`jobs.ts`) |

Rule: nothing hardcodes office hours, a weekend or a holiday. A service that needs to know whether a date was a working day takes the calendar from `getWorkingContext(db, organizationId)` and passes it down; `WEEKEND_DAYS` in `hr-rules.ts` and `DEFAULT_CALENDAR` in `working-calendar.ts` are fallbacks for when nothing has been saved, not the rule. The time zone stays on `CompanyProfile`.

Rule: three kinds of hours, three names, never mixed. **Clocked** is the attendance record (clock in to clock out, less breaks). **Active at the computer** is what the monitoring tracker saw during that time (`sessionMinutes` is the length of the tracked session, which is not the clocked time). **Hours on projects** is `TimeEntry`. The figure somebody types into their own daily report is theirs, shown as "Hours they reported".

Rule: a screen never computes a stored total itself, and a total is never copied into a second table unless it is a cache updated in the same transaction as its source.

## Cross-module workflows

### Prospect to lead
`/leads/prospector` finds businesses as `Prospect` rows (fresh data, not leads). A manager assigns them to salespeople. The owner logs each contact with `logOutreach` (`prospect-crm.ts`, table `ProspectOutreach`): Contacted keeps it a prospect (status Contacted), Not interested closes it (kept, so it is not found or called again), Interested converts it. Conversion is the only writer that turns a prospect into a `Lead` (source "Prospector", owner kept): it creates the lead and its contact, adds the contact history and the call note from `scoreProspect` as lead notes, and sets `Prospect.status = SENT_TO_CRM` (shown as Converted) and `Prospect.leadId`. A lead never goes back to being a prospect; if it goes cold it stays in the CRM with a lost stage. From here the flow is Lead to cash.

Field prospects (decision 71 and 73) take a longer road to the same conversion. A field agent's visit (`recordVisit`, `field-visits.ts`, tables `ProspectVisit` and `Prospect`) with the outcome Demo requested opens a `DemoBooking` and notifies the onboarding team (`prospector.schedule_demo`). Booking it (`scheduleDemo`, `demo-bookings.ts`) calls the same `convertProspectToLead` as Interested on a call, so the duplicate, do-not-contact and claim rules are identical; the lead's owner is the agent who found the business, the booking gets `leadId`, and the lead gets an APPOINTMENT activity. Done, No show and Cancelled are written on the lead's timeline; a request cancelled before booking marks the prospect `lastOutcome DEMO_CANCELLED` so it is back on the agent's go-back list. Visit photos stay on the visit (`StoredFile` owner PROSPECT_VISIT) and are shown on the lead page. Managers read all of this, never write it, through `field-reports.ts` (per agent and company day, with the no-location and impossible-travel checks shown as counts).

### Lead to cash
1. Lead created → `ensureContactForLead` links or creates the `Contact`.
2. `convertLead` (`conversion.ts`) links or creates the `Client`, marks contact and organization as customers, keeps history, creates one draft invoice.
   - Then, if a project template is linked to the lead's service plan, `projectForWonLead` (`project-automations.ts`) creates the client's project from it once (`Project.sourceLeadId`).
3. Quote (`sales.ts createQuote`) → `decideQuote` (staff or portal) → `convertQuoteToInvoice` once (`Quote.invoiceId`).
4. `issueInvoice` posts Dr receivable / Cr revenue (`sourceType INVOICE`); `cancelInvoice` posts a reversal.
5. `recordPayment` allocates FIFO (`PaymentAllocation`), excess becomes an advance; row locks and idempotency key.
6. Credit notes and write-offs reduce the balance by reversal entries (`bookkeeping.ts`).
7. Commissions: `accrueCommissions` (`commissions.ts:37`) creates `CommissionEntry` per allocation (unique `allocationId`), then approve → pay, each posting a journal. Approved entries in a payroll run's currency are claimed by the draft run (`CommissionEntry.payrollRunId`), taxed on the payslip, cleared from the payroll payable when the run posts and marked paid when the run is paid (`payroll.ts`); the rest are paid by hand on the commissions screen. SaaS Solution subscriptions (Subscription.productId) also earn BDE and Deployment Agent lines from their PAID invoices through `accrueSolutionCommissions` (`solution-commissions.ts`), each with a `payoutOn` before which it cannot be approved; on those invoices the sales agent share is skipped.
- **Gap:** step 7 runs as a daily job, not when a payment is recorded.
- Notifications (`src/lib/events.ts`): lead assigned; portal quote decision to the quote author; invoice issued to client portal users; payment received to the sales owner and client portal users.

### Retainers
`createSubscription` → `generateDueInvoices` (unique `SubscriptionInvoice` per period, so a period bills once). **Gap:** no scheduler; someone must run it.

### Projects
Project → members with cost rates → tasks (subtasks, dependencies, recurrence) → `TimeEntry` → `projectProfitability`; milestones can be billed (`billMilestone`) into invoices. Client-visible tasks show in the portal. Task assignment and comments notify (`src/app/(app)/projects/actions.ts`).

### Content
`createContent` → versions on every wording change → `transition` through review: client posts need client approval in the portal, own posts need internal approval → marked published by a person (no platform posting). Notifications on review steps (`content.ts`).

### Spend
Expense voucher: submit → review → approve (budget check, `budgetStatus`) → `postVoucher` (Dr expense / Cr payable) → `payVoucher`. Vendor: opportunity → application → work order → delivery → bill → approve → `postBill` → `payBill`; vendor ledger from the books (`vendorLedger`). Asset purchases are separate (`assets.ts`, `sourceType ASSET_PURCHASE`), not created from vouchers. Company items in staff hands (`asset-custody.ts`, owner of `AssetAssignment` handovers): HR records items outside the books (`inBooks = false`, no journal), issues them (employee notified, confirms receipt on My profile), takes them back with condition, writes off its own items; issuing against an open equipment request approves that `EmployeeRequest` in the same transaction.

### People
Attendance and leave (balances, approvals) → payroll run: create → bonus → approve (separation of duties) → `postRun` → `payRun` → payslips; each employee is notified when the run is paid. Vendor portal users are notified when a bill is approved, rejected or paid. Monitoring is consent-gated and separate (`docs/MONITORING.md`).

### Staff and campaigns
Staff are created by `createStaff` (no password; setup link) and change status through `setStaffStatus` / `setStaffArchived`, which stop sign-in and keep history. Campaign membership (`setCampaignTeam`) notifies people added and shows the campaign in their My tasks. Leads and projects point to a campaign; `campaignMetrics` counts them from those rows, so nothing is copied or double-counted. Details: `docs/STAFF_AND_CAMPAIGNS.md`.

### Projects, collaboration and the client portal
`src/lib/events.ts` tells people about project work: added to a project, task assigned or reassigned, task sent to review or finished (manager and creator), project status changed (team), comments (assignee, creator, manager and earlier commenters) and `@name` mentions (project members only; an ambiguous first name mentions nobody). A client's portal users see only their own client's projects, the tasks marked client-visible and the comments marked shared (`TaskComment.internal = false`); a client message goes to the assignee, manager and creator, and a staff comment is shared with the client only when the person ticks "Share this comment with the client" on a client-visible task (`src/lib/portal.ts`).

### Workfolio
A clocked-in person starts a browser screen share themselves; the dock saves a snapshot every policy interval while sharing; the server applies the policy again (`storeScreenshot`, `requireSession`). Managers see who is working and the last snapshot time (`liveStatus`), not a live feed.

### Period controls
`PeriodLock` blocks posting into closed periods; year-end close posts `YEAR_END_CLOSE` entries excluded from period P&L.

## Contracts every change keeps

1. **Transactions.** A business event that touches more than one row runs in one `db.$transaction` inside a `src/lib` service. Pages and actions do not write multi-row changes themselves.
2. **Ledger.** Money moves only through `postJournal` with a deterministic idempotency key. Posted lines are immutable (DB trigger); corrections are reversals, credit notes or adjustments.
3. **Currency.** Every amount carries its currency; totals are per currency; only consolidated reports convert using `ExchangeRate`.
4. **Organization scope.** Every query filters by `organizationId`; record scope helpers apply for own-scope roles; portals never take a client or vendor id from the request.
5. **Audit.** Every sensitive change calls `audit(...)` (`src/lib/auth.ts:213`) with before/after where it matters.
6. **Notify.** When an event creates work or news for someone else, notify them after the service commits: add a function to `src/lib/events.ts` (recipients, wording, `dedupeKey`), test it in `events.integration.test.ts`, and call it from the action. Low-level helpers are in `src/lib/notifications.ts`.
7. **Derived numbers.** Progress, profitability, goals, balances and dashboard figures are computed from source rows, not typed in.
8. **Lists and KPIs.** Lists page with `paging()` (`src/lib/paging.ts`); KPIs come from aggregates (`count`, `groupBy`, `aggregate`), never from a page of rows or a capped `findMany`.

## External integration contracts

### Added 2026-10-17 (details in `docs/AUTOMATION_AND_GROWTH.md`)

| Fact | Owner | Flows to |
|---|---|---|
| Daily job outcome | `JobRun` via `runJobs` | Scheduled Jobs page; each job calls the owning service (billing, commissions, expiry, reminders, retention) and notifies |
| Support request and thread | `src/lib/support.ts` | client portal (own client only), staff queue, notifications both ways |
| Deliverable and its decisions | `src/lib/deliverables.ts` | project page, client Approvals, project team notifications |
| Discovery call | `book` (`discovery.ts`) | Meeting (guest link), lead activity and stage, host notification, calendar invites |
| Website lead | `captureLead` (`lead-capture.ts`) | Leads (source, UTM, campaign), round robin assignee notification, campaign performance |
| Campaign spend | `campaign-performance.ts` | campaign page, internal and client reports; leads and wins come from the CRM, never copied |
| Agreement and signature | `src/lib/agreements.ts` | agreement pages, PDF, creator notification; vendor files in `StoredFile` (`VENDOR_DOC`) feed the `document_expiry` job |
| Influencer post numbers and status | `src/lib/clout.ts` (`checkPost`, worker `runDueBatch`; sources in `clout-providers.ts`) | `/clout`, post pages, client portal (own client only), shared report, CSV exports; campaign owner notified when a post becomes unavailable |
| Fast-lane places and effective refresh interval | `reallocateBucket` (`clout.ts`) from `CloutQuota` and the timers | every Clout Leader screen (shows the fallback notice) |
| Leads from an influencer promo code | read from `Lead.utmCampaign` / `Lead.tags` by `clout-views.ts`, never copied | post page, campaign page, report |
| Logged time review | `decideTime` (`project-finance.ts`) | project time list, notification to the person; profitability unchanged |

| Integration | State | Contract |
|---|---|---|
| SMTP | needs credentials | sending is a no-op with "not configured" shown |
| Anthropic assistant | needs `ANTHROPIC_API_KEY` | permission-checked queries only |
| WhatsApp | click-to-chat links only | labelled as links, never "sent" |
| Monitoring agent | `agent/`, device token | ingest only from enrolled devices; consent required |
| Ads, social posting, bank feeds, calendar sync | not built | never shown as connected |

## Reseller partner billing (2026-11-16)

Owner: `src/lib/partner-resale.ts`. Resale terms (`PartnerResaleTerm`) and schools (`ResaleSchool`, each a `Client`) are set by the partner team (`partners.manage`); monthly counts (`ResaleCount`) come from the partner and are confirmed by staff. Confirmed counts become **draft** invoices (to the partner's billing client for Partner collects, to each school for Hifi collects); Finance issues them through `issueInvoice` (journal, number, bank snapshot). A partner's payment report (`PartnerPaymentNotice` + receipt file) becomes money only when Finance confirms it, through `recordPayment` with key `partner-notice:<id>`. Reports: invoices, receivables and receipts as for any client. Portal views: partner My schools and Invoices. Details: `docs/PARTNER_STACK.md`.

## Client request to task (2026-11-18)

Client portal → `raiseRequest` (project must be the session client's, open) → notice to the project manager → project page Overview and Approvals list it → the project manager or `projects.manage` calls `approveRequest` (one transaction: claim the request, create the client-visible task, link it; then `taskAssigned` and a portal notice) or `declineRequest` (reason required, portal notice). `ClientRequest` owns the ask and the decision; `Task` owns the work from then on. No financial effect.


## Hand a task to a team member (2026-12-18)

Owner: `src/lib/tasks.ts` `handTask`. Who: the project's manager or `projects.manage`. Writes `Task.assigneeId` and `Task.assignedAt`
only. Then: audit `task.hand`, notification to the new assignee (`taskAssigned`), board and `/me/tasks` revalidated. Reads:
`/me/tasks?show=team` (`src/lib/team-work.ts`) lists open tasks held by others in projects the person manages or tasks they created.
No portal, money or report effect beyond what assignment already feeds (deadline countdown starts from `assignedAt`).

## Plan my week (2026-12-19)

Owner: `src/lib/my-week.ts` `planMyTask`. Who: the task's assignee only (not even the manager). Writes `Task.plannedFor` and
`Task.planOrder` (the rest of that day is renumbered in one transaction); never the due date or the assignee, so nobody is notified.
Audit `task.plan_day` (web and `POST /api/mobile/v1/week`). Reads: `/me/week` and the app's My week; the manager's Team tab
(`loadTeamWeek`) counts each open task on its planned day, or its due day until planned. Board order: `reorderColumn` writes
`Task.sortOrder` for a whole column (manager or `projects.manage`, audit `task.reorder`). No portal, money or report effect.
