// Scheduled jobs: the work that used to wait for someone to press a button. Every job is idempotent (running it twice in a day
// does nothing the second time), runs once per organization per company-local day unless forced, is serialised by the database
// (one RUNNING row per job) so two servers cannot run it at once, and leaves a JobRun row saying what it did or why it failed.
// Nothing here issues invoices or posts money: billing creates DRAFT invoices and tells finance; commission accrual uses its
// existing once-per-allocation rule. Free of Next.js imports so it can be tested against the database.
import type { PrismaClient } from "@prisma/client";
import { accrueCommissions } from "./commissions";
import { accrueSolutionCommissions, dueOn } from "./solution-commissions";
import { sendWeeklyReviewRequests, settlePmBonuses } from "./client-reviews";
import { missingReports } from "./daily-reports";
import { generateEndOfDay } from "./scorecards";
import { sendOwnerDaily } from "./owner-daily";
import { formatMoney } from "./money";
import { notifyMany, usersWithPermission } from "./notifications";
import { purgeMonitoring } from "./monitoring";
import { RECEIPT_DAYS, pruneReceipts } from "./mobile-outbox";
import { sendCertificateReminders } from "./partner-stack";
import { sendIdentityRecheckReminders } from "./partner-identity";
import { runResaleDaily } from "./partner-resale";
import { feedHealthAlerts } from "./solution-feed";
import { sendAcademyWeekly } from "./partner-academy";
import { sendWeeklyDigests } from "./weekly-digest";
import { importSearchData } from "./search-import";
import { sendSearchWeekly } from "./search-growth";
import { appUrl, sendTemplateQuietly } from "./email-template-store";
import { expireContracts, expireQuotes, generateDueInvoices } from "./sales";
import { defaultStorage } from "./storage";
import { type Calendar, getWorkingContext } from "./working-calendar";

type Db = PrismaClient;
export type JobContext = { db: Db; organizationId: string; today: string; now: Date; actorId: string; calendar: Calendar; holidays: string[] };
// notBefore: HH:MM company-local; the scheduler waits for it (a forced manual run does not).
// notBeforeClose: wait until the office closes, whatever the working calendar says that is (plus afterCloseMinutes).
export type JobDef = { key: string; label: string; what: string; notBefore?: string; notBeforeClose?: boolean; afterCloseMinutes?: number; run: (c: JobContext) => Promise<string> };

// "18:30" + 15 → "18:45", capped at 23:59 so the job still runs that day
export function addMinutesToTime(hhmm: string, minutes: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const t = Math.min(23 * 60 + 59, h * 60 + m + minutes);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

const SYSTEM_ACTOR = "system-job";
const day = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (s: string, n: number) => day(new Date(Date.parse(`${s}T00:00:00Z`) + n * 86_400_000));
// ISO-ish week id, so a weekly reminder is sent once a week
const weekId = (s: string) => { const d = new Date(`${s}T00:00:00Z`); const j = new Date(Date.UTC(d.getUTCFullYear(), 0, 1)); return `${d.getUTCFullYear()}-W${Math.ceil(((d.getTime() - j.getTime()) / 86_400_000 + j.getUTCDay() + 1) / 7)}`; };

export const JOBS: JobDef[] = [
  {
    key: "subscription_billing", label: "Retainer billing", what: "Creates draft invoices for subscriptions that are due and tells finance to review and issue them.",
    async run({ db, organizationId, today, actorId }) {
      const made = await generateDueInvoices(db, { organizationId, today, actorId });
      if (made.length > 0) {
        await notifyMany(db, await usersWithPermission(db, organizationId, "finance.post"), { kind: "billing.drafts", title: `${made.length} retainer invoice${made.length === 1 ? "" : "s"} ready to review`, body: "Created from active subscriptions. Check and issue them.", link: "/finance/invoices?status=DRAFT", dedupeKey: `billing-drafts:${organizationId}:${today}` });
      }
      return `${made.length} draft invoice${made.length === 1 ? "" : "s"} created`;
    },
  },
  {
    key: "commission_accrual", label: "Commissions", what: "Works out commissions for payments received (once per payment), then tells the approvers.",
    async run({ db, organizationId, today, actorId }) {
      const r = await accrueCommissions(db, { organizationId, actorId });
      const sol = await accrueSolutionCommissions(db, { organizationId, actorId });
      const n = r.created + sol.created;
      if (n > 0) await notifyMany(db, await usersWithPermission(db, organizationId, "commissions.approve"), { kind: "commission.ready", title: `${n} commission${n === 1 ? "" : "s"} waiting for approval`, link: "/finance/commissions", dedupeKey: `commission-ready:${organizationId}:${today}` });
      return `${r.created} commission${r.created === 1 ? "" : "s"} worked out; ${sol.created} BDE / Deployment Agent line${sol.created === 1 ? "" : "s"}`;
    },
  },
  {
    key: "solution_commission_due", label: "Solution commissions due tomorrow",
    what: "The day before BDE and Deployment Agent commissions fall due (the payout day after the Client's refund window), emails the people who approve commissions who is due what, so they can approve and pay on the day. Once per day.",
    async run({ db, organizationId, today }) {
      const tomorrow = addDays(today, 1);
      const d = await dueOn(db, organizationId, tomorrow);
      if (d.count === 0) return `Nothing falls due on ${tomorrow}`;
      const approvers = await usersWithPermission(db, organizationId, "commissions.approve");
      const people = await db.user.findMany({ where: { id: { in: approvers }, active: true }, select: { id: true, name: true, email: true } });
      const list = d.people.map((x) => `${x.name}: ${formatMoney(x.total.toString(), x.currency)} (${x.lines} line${x.lines === 1 ? "" : "s"})`).join("; ");
      const link = `${appUrl()}/finance/commissions`;
      const label = new Date(`${tomorrow}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
      let sent = 0;
      for (const u of people) {
        if (!u.email) continue;
        const r = await sendTemplateQuietly(db, { organizationId, key: "solution_commissions_due", to: u.email, purpose: "NOREPLY", relatedType: "SolutionCommissionsDue", relatedId: `${organizationId}:${tomorrow}`, buttonUrl: link, vars: { first_name: u.name.split(/\s+/)[0] ?? "", date: label, lines: String(d.count), waiting: String(d.waitingApproval), people: list, link } });
        if (r) sent++;
      }
      await notifyMany(db, people.map((u) => u.id), { kind: "commission.due", title: `${d.count} Solution commission line${d.count === 1 ? "" : "s"} due ${label}`, body: list.slice(0, 300), link: "/finance/commissions", dedupeKey: `solution-commission-due:${organizationId}:${tomorrow}` });
      return `${d.count} line${d.count === 1 ? "" : "s"} due ${tomorrow}; ${sent} email${sent === 1 ? "" : "s"} sent`;
    },
  },
  {
    key: "client_weekly_reviews", label: "Weekly client review forms", what: "Every Monday, makes a form for each active service client (an active project or retainer) to rate the week before. Clients with an open project get the rating link inside their Monday project update at 9:00 (one email); clients with only a retainer get the form by email on its own. Clients without an email get the form in their portal, and staff can copy the link from the client's Delivery tab.",
    async run({ db, organizationId, today, now }) {
      if (new Date(`${today}T00:00:00Z`).getUTCDay() !== 1) return "Sent on Mondays only";
      const r = await sendWeeklyReviewRequests(db, { organizationId, today, now });
      return `${r.created} review form${r.created === 1 ? "" : "s"} for the week of ${r.weekStart}, ${r.emailed} emailed on their own, ${r.inUpdate} going in the Monday project update`;
    },
  },
  {
    key: "pm_monthly_bonus", label: "Project manager monthly bonus", what: "From the 8th of each month, works out last month's project manager bonus for every client from the reviews the client gave, and tells the project manager and the approvers.",
    async run({ db, organizationId, today, actorId }) {
      const r = await settlePmBonuses(db, { organizationId, today, actorId });
      if (!r.month) return "Waits for the 8th of the month";
      return `${r.month}: ${r.earned} earned, ${r.notEarned} not earned`;
    },
  },
  {
    key: "expiry_sweep", label: "Quotation and contract expiry", what: "Marks sent quotations past their valid-until date as expired and active contracts past their end date as expired.",
    async run({ db, organizationId, today }) {
      const [q, c] = await Promise.all([expireQuotes(db, organizationId, today), expireContracts(db, organizationId, today)]);
      return `${q} quotation${q === 1 ? "" : "s"} and ${c} contract${c === 1 ? "" : "s"} expired`;
    },
  },
  {
    key: "partner_certificates", label: "Partner certificate reminders", what: "Emails partners before a Hifi Partner Stack certificate expires (the first and final reminder days are set in Partner Stack settings) and tells the Partner Managers.",
    async run({ db, organizationId, now }) {
      const n = await sendCertificateReminders(db, organizationId, now);
      return `${n} reminder${n === 1 ? "" : "s"} sent`;
    },
  },
  {
    key: "partner_identity_recheck", label: "Partner identity re-check reminders", what: "Emails partners 30 days before their yearly identity re-check is due, asking them to confirm or update their details. Payouts pause if the re-check lapses.",
    async run({ db, organizationId, now }) {
      const n = await sendIdentityRecheckReminders(db, organizationId, now);
      return `${n} reminder${n === 1 ? "" : "s"} sent`;
    },
  },
  {
    key: "partner_resale_billing", label: "Reseller billing", what: "On the 1st, asks resellers for last month's student counts. On the billing day (Partner Stack settings, default the 5th), makes draft invoices for last month from the confirmed counts for Finance to review. Warns a reseller 7 days after an invoice is due, and tells the partner team and Finance which schools to pause when it stays unpaid.",
    async run({ db, organizationId, now }) {
      return runResaleDaily(db, organizationId, now);
    },
  },
  {
    key: "solution_feed_health", label: "Live Solutions check", what: "Tells the partner team when a Solution has stopped sending its live results, or when reported client workspaces are still waiting to be linked to a Hifi One client.",
    async run({ db, organizationId, today, now }) {
      const people = await usersWithPermission(db, organizationId, "partners.manage");
      return feedHealthAlerts(db, organizationId, now, today, (title, body, dedupeKey) => notifyMany(db, people, { kind: "partner.solution_feed", title, body, link: "/partner-stack/live", dedupeKey }));
    },
  },
  {
    key: "project_weekly_digest", label: "Weekly project emails", notBefore: "09:00",
    what: "Every Monday at 9:00, emails the owners how every active project stands (at risk, to watch, on track) and what moved last week, and emails each client with an active project their progress, finished work, what is waiting for their approval and, when last week's review is due, the link to rate it. Once per person and client each week.",
    async run({ db, organizationId, today }) {
      if (new Date(`${today}T00:00:00Z`).getUTCDay() !== 1) return "Sent on Mondays only";
      const r = await sendWeeklyDigests(db, { organizationId, today });
      return `Week of ${r.week}: ${r.owners} owner${r.owners === 1 ? "" : "s"} and ${r.clients} client${r.clients === 1 ? "" : "s"} sent`;
    },
  },
  {
    key: "search_import", label: "Search and visit figures", notBefore: "07:00",
    what: "Every morning, brings in the last 10 days of Google Search Console (clicks, positions, search terms, pages), Google Analytics (visits by country and source, including AI assistants) and Bing Webmaster Tools for the Search growth dashboard. Services without a key in Settings → Integrations are skipped and shown as not connected.",
    async run({ db, organizationId, today, now }) {
      const r = await importSearchData(db, { organizationId, today, now });
      const failed = r.filter((x) => x.status === "failed");
      if (failed.length) await notifyMany(db, await usersWithPermission(db, organizationId, "integrations.manage"), { kind: "search.import_failed", title: `Search growth: ${failed.map((x) => x.provider.replace("_", " ").toLowerCase()).join(", ")} import failed`, body: failed[0].message.slice(0, 300), link: "/sales/search", dedupeKey: `search-import:${organizationId}:${today}` });
      return r.map((x) => `${x.provider}: ${x.status === "ok" ? x.message : x.status === "not_configured" ? "not connected" : `failed (${x.message})`}`).join(" · ");
    },
  },
  {
    key: "search_weekly", label: "Weekly search growth email", notBefore: "09:00",
    what: "Every Monday at 9:00, emails everyone who can see Search growth last week's website leads by country and source, Clients won from search, search clicks, top search terms and visits from AI answers. Once per person each week.",
    async run({ db, organizationId, today }) {
      if (new Date(`${today}T00:00:00Z`).getUTCDay() !== 1) return "Sent on Mondays only";
      const link = `${appUrl()}/sales/search`;
      const r = await sendSearchWeekly(db, { organizationId, today }, {
        link, usersWith: (perm) => usersWithPermission(db, organizationId, perm),
        send: (to, relatedId, vars) => sendTemplateQuietly(db, { organizationId, key: "search_weekly_owner", to, relatedType: "SearchWeekly", relatedId, buttonUrl: link, vars }),
        notify: (ids, title, body, dedupeKey) => notifyMany(db, ids, { kind: "search.weekly", title, body, link: "/sales/search", dedupeKey }),
      });
      return `Week ${r.week}: ${r.sent} sent`;
    },
  },
  {
    key: "partner_academy_weekly", label: "Partner Academy weekly email", what: "Every Monday, emails everyone who manages partners a summary of the Partner Academy: training certificates, final and refresher tests, certificates expiring soon, and tests short of questions.",
    async run({ db, organizationId, today, now }) {
      if (new Date(`${today}T00:00:00Z`).getUTCDay() !== 1) return "Sent on Mondays only";
      const r = await sendAcademyWeekly(db, organizationId, { now, weekKey: weekId(today) });
      return `Weekly summary emailed to ${r.sent} ${r.sent === 1 ? "person" : "people"}`;
    },
  },
  {
    key: "invoice_reminders", label: "Invoice reminders", what: "Weekly reminder to finance and to the client about overdue invoices, and a heads-up to the client three days before an invoice is due.",
    async run({ db, organizationId, today }) {
      const open = await db.invoice.findMany({ where: { organizationId, status: { in: ["ISSUED", "PARTIALLY_PAID"] }, dueDate: { not: null } }, select: { id: true, number: true, clientId: true, total: true, amountPaid: true, creditedAmount: true, currency: true, dueDate: true, client: { select: { name: true } } } });
      const finance = await usersWithPermission(db, organizationId, "finance.view");
      const wk = weekId(today);
      let overdue = 0, soon = 0;
      const clientUsers = new Map<string, string[]>();
      const portal = async (clientId: string) => { if (!clientUsers.has(clientId)) clientUsers.set(clientId, (await db.user.findMany({ where: { clientId, active: true }, select: { id: true } })).map((u) => u.id)); return clientUsers.get(clientId)!; };
      for (const i of open) {
        const due = day(i.dueDate!);
        const owed = i.total.sub(i.amountPaid).sub(i.creditedAmount);
        if (owed.lte(0)) continue;
        if (due < today) {
          overdue++;
          const days = Math.round((Date.parse(today) - Date.parse(due)) / 86_400_000);
          await notifyMany(db, finance, { kind: "invoice.overdue", title: `Overdue: ${i.number} (${i.client.name})`, body: `${formatMoney(owed, i.currency)}, ${days} day${days === 1 ? "" : "s"} late`, link: `/finance/invoices/${i.id}`, dedupeKey: `overdue:${i.id}:${wk}` });
          await notifyMany(db, await portal(i.clientId), { kind: "invoice.overdue", title: `Invoice ${i.number} is overdue`, body: `${formatMoney(owed, i.currency)} was due on ${due}`, link: `/portal/invoices/${i.id}`, dedupeKey: `overdue-client:${i.id}:${wk}` });
        } else if (due === addDays(today, 3)) {
          soon++;
          await notifyMany(db, await portal(i.clientId), { kind: "invoice.due_soon", title: `Invoice ${i.number} is due in 3 days`, body: `${formatMoney(owed, i.currency)} due on ${due}`, link: `/portal/invoices/${i.id}`, dedupeKey: `due-soon:${i.id}` });
        }
      }
      return `${overdue} overdue invoice${overdue === 1 ? "" : "s"} reminded, ${soon} due-soon notice${soon === 1 ? "" : "s"}`;
    },
  },
  {
    key: "task_reminders", label: "Task reminders", what: "Tells people about tasks due tomorrow. The 2-hour and late alerts are sent by the minute, from the deadline time.",
    async run({ db, organizationId, today }) {
      const tomorrow = addDays(today, 1);
      const rows = await db.task.findMany({
        where: { assigneeId: { not: null }, status: { not: "DONE" }, parentId: null, dueDate: { gte: new Date(`${today}T00:00:00Z`), lt: new Date(`${addDays(today, 2)}T00:00:00Z`) }, project: { organizationId, status: { in: ["ACTIVE", "ON_HOLD"] } } },
        select: { id: true, title: true, assigneeId: true, dueDate: true, projectId: true, project: { select: { name: true } } },
      });
      let n = 0;
      for (const t of rows) {
        if (day(t.dueDate!) !== tomorrow) continue;
        n++;
        await notifyMany(db, [t.assigneeId!], { kind: "task.due_soon", title: `Due tomorrow: ${t.title}`, body: t.project.name, link: `/projects/${t.projectId}?task=${t.id}`, dedupeKey: `task-due:${t.id}` });
      }
      return `${n} task reminder${n === 1 ? "" : "s"}`;
    },
  },
  {
    key: "daily_report_missing", label: "Daily report reminders", what: "Each morning, reminds anyone who did not send yesterday's daily report (working days only, not on leave) and tells HR how many are missing.",
    async run({ db, organizationId, today, calendar, holidays }) {
      const yesterday = addDays(today, -1);
      const missing = await missingReports(db, organizationId, yesterday, calendar.timezone, { weekend: calendar.weekendDays, holidays });
      for (const m of missing) {
        await notifyMany(db, [m.userId], { kind: "report.missing", title: `Your daily report for ${yesterday} is missing`, body: "Write it on My Daily Report. It takes a minute.", link: `/me/report?date=${yesterday}`, dedupeKey: `report-missing:${m.userId}:${yesterday}` });
      }
      if (missing.length > 0) {
        await notifyMany(db, await usersWithPermission(db, organizationId, "attendance.view_all"), { kind: "report.missing", title: `${missing.length} daily report${missing.length === 1 ? "" : "s"} missing for ${yesterday}`, body: missing.slice(0, 5).map((m) => m.name).join(", ") + (missing.length > 5 ? "…" : ""), link: `/hr/reports?date=${yesterday}&show=missing`, dedupeKey: `report-missing-hr:${organizationId}:${yesterday}` });
      }
      return `${missing.length} missing report${missing.length === 1 ? "" : "s"} for ${yesterday}`;
    },
  },
  {
    key: "end_of_day_report", label: "End-of-day report", what: "At office close, writes the day's record for every employee (attendance, tasks, hours, sales activity against target, daily report) for HR's end-of-day report and the monthly scorecards, nudges anyone whose daily report is still missing, and tells HR the summary.",
    notBeforeClose: true,
    async run({ db, organizationId, today, now, calendar, holidays }) {
      const r = await generateEndOfDay(db, { organizationId, workDate: today, timeZone: calendar.timezone, now, calendar, holidays });
      for (const m of r.missing) {
        await notifyMany(db, [m.userId], { kind: "report.due", title: "Send today's daily report before you leave", body: "It takes a minute on My Daily Report.", link: "/me/report", dedupeKey: `report-due:${m.userId}:${today}` });
      }
      if (r.rows.length > 0) {
        const hr = await usersWithPermission(db, organizationId, "attendance.view_all");
        const bits = [`${r.reported} of ${r.expected} reported`, r.absent.length ? `${r.absent.length} with no attendance` : null, r.belowTarget.length ? `${r.belowTarget.length} agent${r.belowTarget.length === 1 ? "" : "s"} below target` : null].filter(Boolean).join(", ");
        await notifyMany(db, hr, { kind: "report.eod", title: `End-of-day report for ${today} is ready`, body: bits, link: `/hr/reports/eod?date=${today}`, dedupeKey: `eod:${organizationId}:${today}` });
      }
      return `${r.expected} expected, ${r.reported} reported, ${r.missing.length} missing, ${r.belowTarget.length} below target, ${r.absent.length} absent`;
    },
  },
  {
    key: "owner_daily_report", label: "Daily staff report to owners", what: "Fifteen minutes after the office closes, emails everyone with the Executive dashboard the day in one place: who was present, late, absent, on leave or out for work; tasks finished and late; issues and reviews still open; and who has not sent the daily report. The button opens the attendance report for the day (PDF and Excel). Skipped on days nobody was expected at work.",
    notBeforeClose: true, afterCloseMinutes: 15,
    async run({ db, organizationId, today, now, calendar }) {
      const r = await sendOwnerDaily(db, { organizationId, date: today, calendar, now });
      if (r.skipped) return r.skipped;
      return `${r.day!.present} of ${r.day!.expected} present; ${r.sent} email${r.sent === 1 ? "" : "s"} sent`;
    },
  },
  {
    key: "monitoring_purge", label: "Time tracking retention", what: "Deletes screenshots and activity records that passed the retention period in the monitoring policy.",
    async run({ db }) {
      const r = await purgeMonitoring(db, defaultStorage());
      return `${r.screenshots} screenshot${r.screenshots === 1 ? "" : "s"}, ${r.buckets} activity and ${r.appUsage} application records removed`;
    },
  },
  {
    key: "mobile_receipts_purge", label: "Phone app receipts", what: `Forgets which phone-app actions were already done once they are older than ${RECEIPT_DAYS} days (the app stops retrying long before).`,
    async run({ db, now }) {
      const r = await pruneReceipts(db, now);
      return `${r.count} receipt${r.count === 1 ? "" : "s"} removed`;
    },
  },
  {
    key: "document_expiry", label: "Document expiry", what: "Warns about vendor and employee documents that expire within 30 days, about documents that expired, and about documents HR asked for that are overdue.",
    async run({ db, organizationId, today }) {
      const limit = addDays(today, 30);
      const files = await db.storedFile.findMany({ where: { organizationId, deletedAt: null, expiresOn: { not: null, lte: limit }, ownerType: { in: ["VENDOR_DOC", "EMPLOYEE"] } }, select: { id: true, filename: true, expiresOn: true, ownerType: true, ownerId: true, category: true } });
      const hr = await usersWithPermission(db, organizationId, "hr.view_sensitive");
      const vendorsPeople = await usersWithPermission(db, organizationId, "vendors.manage");
      let n = 0;
      for (const f of files) {
        const expired = f.expiresOn! < today;
        const milestone = expired ? "expired" : f.expiresOn! <= addDays(today, 7) ? "7" : "30";
        n++;
        const who = f.ownerType === "VENDOR_DOC" ? (await db.vendor.findUnique({ where: { id: f.ownerId }, select: { name: true } }))?.name ?? "a vendor" : (await db.user.findUnique({ where: { id: f.ownerId }, select: { name: true } }))?.name ?? "an employee";
        await notifyMany(db, f.ownerType === "VENDOR_DOC" ? vendorsPeople : hr, { kind: "document.expiry", title: expired ? `Expired: ${f.category ?? f.filename} (${who})` : `Expires ${f.expiresOn}: ${f.category ?? f.filename} (${who})`, link: f.ownerType === "VENDOR_DOC" ? `/vendors/${f.ownerId}?tab=documents` : `/hr/employees`, dedupeKey: `doc-expiry:${f.id}:${milestone}` });
      }
      // Documents HR asked for that are past their date: remind the employee (and HR) once a week until they arrive
      const late = await db.documentRequest.findMany({ where: { organizationId, status: { in: ["REQUESTED", "REJECTED"] }, dueOn: { not: null, lt: today } }, select: { id: true, userId: true, category: true, dueOn: true } });
      const wk = weekId(today);
      for (const r of late) {
        n++;
        await notifyMany(db, [r.userId], { kind: "document.overdue", title: `Still needed: your ${r.category}`, body: `HR asked for it by ${r.dueOn}. Upload it on My Documents.`, link: "/me/documents", dedupeKey: `doc-request-late:${r.id}:${wk}` });
        const who = (await db.user.findUnique({ where: { id: r.userId }, select: { name: true } }))?.name ?? "an employee";
        await notifyMany(db, hr, { kind: "document.overdue", title: `Overdue: ${r.category} from ${who}`, body: `Asked for by ${r.dueOn}`, link: "/hr/documents", dedupeKey: `doc-request-late-hr:${r.id}:${wk}` });
      }
      return `${n} document notice${n === 1 ? "" : "s"}`;
    },
  },
];

export const jobKeys = JOBS.map((j) => j.key);

function companyToday(timeZone: string, now: Date) {
  try { return now.toLocaleDateString("en-CA", { timeZone }); } catch { return day(now); }
}

function companyTime(timeZone: string, now: Date) {
  try { return now.toLocaleTimeString("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false }); } catch { return now.toISOString().slice(11, 16); }
}

export type RunOptions = { now?: Date; only?: string[]; trigger?: "SCHEDULE" | "MANUAL" | "SCRIPT"; force?: boolean; organizationId?: string; startedById?: string };
export type RunResult = { organizationId: string; key: string; status: "OK" | "FAILED" | "SKIPPED"; summary: string };

export async function runJobs(db: Db, o: RunOptions = {}): Promise<RunResult[]> {
  const now = o.now ?? new Date();
  const orgs = await db.organization.findMany({ where: o.organizationId ? { id: o.organizationId } : {}, select: { id: true } });
  const out: RunResult[] = [];
  for (const org of orgs) {
    const { calendar, holidayDates: holidays } = await getWorkingContext(db, org.id);
    const today = companyToday(calendar.timezone, now);
    const localTime = companyTime(calendar.timezone, now);
    for (const job of JOBS.filter((j) => !o.only || o.only.includes(j.key))) {
      const done = await db.jobRun.findFirst({ where: { organizationId: org.id, key: job.key, runDate: today, status: "OK" } });
      if (done && !o.force) { out.push({ organizationId: org.id, key: job.key, status: "SKIPPED", summary: "Already ran today" }); continue; }
      const notBefore = job.notBeforeClose ? addMinutesToTime(calendar.workEnd, job.afterCloseMinutes ?? 0) : job.notBefore;
      if (notBefore && !o.force && localTime < notBefore) { out.push({ organizationId: org.id, key: job.key, status: "SKIPPED", summary: `Waits until ${notBefore}` }); continue; }
      // A run that never finished (the server stopped) must not block the job for ever
      await db.jobRun.updateMany({ where: { organizationId: org.id, key: job.key, status: "RUNNING", startedAt: { lt: new Date(now.getTime() - 30 * 60_000) } }, data: { status: "FAILED", error: "Timed out", finishedAt: now } });
      // The database allows only one RUNNING row per job and organization, so a second runner is refused here, not later
      let run;
      try { run = await db.jobRun.create({ data: { organizationId: org.id, key: job.key, trigger: o.trigger ?? "SCHEDULE", runDate: today, startedById: o.startedById ?? null } }); }
      catch (e) { if ((e as { code?: string }).code === "P2002") { out.push({ organizationId: org.id, key: job.key, status: "SKIPPED", summary: "Another run is in progress" }); continue; } throw e; }
      try {
        const summary = await job.run({ db, organizationId: org.id, today, now, actorId: o.startedById ?? SYSTEM_ACTOR, calendar, holidays });
        await db.jobRun.update({ where: { id: run.id }, data: { status: "OK", summary, finishedAt: new Date() } });
        out.push({ organizationId: org.id, key: job.key, status: "OK", summary });
      } catch (e) {
        const msg = (e instanceof Error ? e.message : "Unknown error").slice(0, 500);
        await db.jobRun.update({ where: { id: run.id }, data: { status: "FAILED", error: msg, finishedAt: new Date() } });
        out.push({ organizationId: org.id, key: job.key, status: "FAILED", summary: msg });
      }
    }
  }
  return out;
}
