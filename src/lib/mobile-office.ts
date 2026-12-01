// The Owner, Finance and Partners sections of the mobile app and the Me extras (0.7.0). Figures come from the same loaders as the
// website's dashboard (dashboard-home: ledger balances and receivables aging), so the phone can never disagree with a report.
// Read-only for money: nothing here records a payment, posts a voucher or touches the ledger. Never returned: bank details,
// CNIC, partner ID documents, anyone else's pay. Currencies are never added together.
import type { PrismaClient } from "@prisma/client";
import { loadAttention, loadHero, loadProfitAndLoss, periodRange } from "./dashboard-home";
import { loadReceivablesAging } from "./statements";
import { statementFor } from "./commissions";
import { ExpenseError, submitVoucher } from "./expenses";
import { leadScope } from "./lead-scope";
import { notifyPermission } from "./notifications";
import { PartnerError, certificateStatus, rejectApplication, typeLabel, updateInquiry } from "./partner-stack";
import { MobileStaffError, type AuditEntry, type StaffCaller } from "./mobile-staff";

type Db = PrismaClient;
const need = (u: StaffCaller, p: string) => { if (!u.permissions.has(p)) throw new MobileStaffError("You do not have access to this."); };
export const officeMessage = (e: unknown): string | null =>
  e instanceof MobileStaffError || e instanceof ExpenseError || e instanceof PartnerError ? e.message : null;
const money = (rows: { currency: string; amount: string }[]) => rows;
const dayStart = (d: string) => new Date(`${d}T00:00:00.000Z`);
const dayEnd = (d: string) => new Date(`${d}T23:59:59.999Z`);

// ---------- Owner ----------

// The company at a glance for dashboard.executive: money in this month, overdue, profit this month, leads, and what is waiting.
export async function ownerToday(db: Db, u: StaffCaller, today: string, now = new Date()) {
  need(u, "dashboard.executive");
  const range = periodRange("month", today);
  const canFinance = u.permissions.has("finance.view");
  const leadWhere = u.permissions.has("crm.view") ? leadScope(u) : null;
  const [hero, pl, attention, projects] = await Promise.all([
    loadHero(db, u.organizationId, range, now, canFinance, leadWhere),
    loadProfitAndLoss(db, u.organizationId, range),
    loadAttention(db, u.organizationId, u, today, now, leadWhere),
    db.project.count({ where: { organizationId: u.organizationId, status: "ACTIVE", archivedAt: null } }),
  ]);
  return {
    month: range,
    collected: canFinance ? money(hero.collected) : null,
    overdue: canFinance ? hero.overdue : null,
    leads: leadWhere ? hero.leads : null,
    profit: pl.map((p) => ({ currency: p.currency, revenue: p.revenue, expenses: (Number(p.direct) + Number(p.opex)).toFixed(2), net: p.netProfit })),
    activeProjects: projects,
    waiting: {
      followUps: attention.followups?.count ?? null, vouchers: attention.vouchers?.count ?? null, commissions: attention.commissions?.count ?? null,
      leave: attention.leave?.count ?? null, notMarked: attention.attendance?.workingToday ? attention.attendance.count : null,
      present: attention.attendance?.present ?? null, staff: attention.attendance?.staff ?? null,
      lateTasks: attention.teamOverdueTasks, openIssues: attention.teamOpenIssues,
    },
  };
}

// ---------- Finance ----------

// Money in today and this month, unpaid invoices by age with the client's number to call, vouchers waiting. Read-only.
export async function financeToday(db: Db, u: StaffCaller, today: string, now = new Date()) {
  need(u, "finance.view");
  const month = periodRange("month", today);
  const sum = (from: string, to: string) => db.payment.groupBy({ by: ["currency"], where: { organizationId: u.organizationId, date: { gte: dayStart(from), lte: dayEnd(to) } }, _sum: { amount: true }, _count: true });
  const reviewer = u.permissions.has("expenses.review") || u.permissions.has("expenses.approve");
  const [todayIn, monthIn, aging, vouchers] = await Promise.all([
    sum(today, today), sum(month.from, month.to), loadReceivablesAging(db, u.organizationId, now),
    reviewer ? db.expenseVoucher.findMany({ where: { organizationId: u.organizationId, status: { in: ["SUBMITTED", "UNDER_REVIEW"] } }, orderBy: { createdAt: "asc" }, take: 30, select: { id: true, number: true, payee: true, description: true, amount: true, currency: true, status: true, date: true } }) : null,
  ]);
  const unpaid = aging.detail;
  const inv = unpaid.length ? await db.invoice.findMany({ where: { id: { in: unpaid.map((d) => d.id) } }, select: { id: true, clientId: true } }) : [];
  const clients = new Map((await db.client.findMany({ where: { id: { in: [...new Set(inv.map((i) => i.clientId))] } }, select: { id: true, phone: true } })).map((c) => [c.id, c.phone]));
  const phoneOf = new Map(inv.map((i) => [i.id, clients.get(i.clientId) ?? null]));
  const BUCKETS = ["Over 90 days", "61-90 days", "31-60 days", "1-30 days", "Not yet due"];
  const buckets = BUCKETS.map((b) => {
    const rows = unpaid.filter((d) => d.bucket === b);
    const by = new Map<string, number>();
    for (const r of rows) by.set(r.currency, (by.get(r.currency) ?? 0) + Number(r.outstanding.toString()));
    return { bucket: b, count: rows.length, amounts: [...by].map(([currency, v]) => ({ currency, amount: v.toFixed(2) })) };
  }).filter((b) => b.count > 0);
  const toList = (rows: { currency: string; _sum: { amount: unknown }; _count: number }[]) => rows.map((r) => ({ currency: r.currency, amount: Number(r._sum.amount ?? 0).toFixed(2), count: r._count }));
  return {
    today: toList(todayIn), month: toList(monthIn), buckets,
    // oldest first, the ones to chase
    invoices: [...unpaid].filter((d) => d.bucket !== "Not yet due").sort((a, b) => (a.dueDate?.getTime() ?? 0) - (b.dueDate?.getTime() ?? 0)).slice(0, 40)
      .map((d) => ({ id: d.id, number: d.number ?? "Draft", client: d.client, phone: phoneOf.get(d.id) ?? null, currency: d.currency, outstanding: d.outstanding.toString(), due: d.dueDate?.toISOString().slice(0, 10) ?? null, bucket: d.bucket })),
    vouchers: vouchers?.map((v) => ({ id: v.id, number: v.number, payee: v.payee, description: v.description, amount: v.amount.toString(), currency: v.currency, status: v.status, date: v.date })) ?? null,
  };
}

// ---------- Partners ----------

// New applications and inquiries, and certificates running out in the next 30 days. ID documents never leave the website.
export async function partnersInbox(db: Db, u: StaffCaller, now = new Date()) {
  need(u, "partners.manage");
  const soon = new Date(now.getTime() + 30 * 86_400_000);
  const [apps, inquiries, certs, partners] = await Promise.all([
    db.partnerApplication.findMany({ where: { organizationId: u.organizationId, status: "NEW" }, orderBy: { createdAt: "asc" }, take: 40, select: { id: true, name: true, phone: true, email: true, city: true, country: true, typeKey: true, company: true, solutionCodes: true, salesExperience: true, createdAt: true } }),
    db.partnerInquiry.findMany({ where: { organizationId: u.organizationId, status: "NEW" }, orderBy: { createdAt: "asc" }, take: 40, select: { id: true, name: true, phone: true, email: true, city: true, interestedType: true, message: true, createdAt: true } }),
    db.partnerCertificate.findMany({ where: { organizationId: u.organizationId, status: "ACTIVE", expiresAt: { not: null, lte: soon } }, orderBy: { expiresAt: "asc" }, take: 40, select: { id: true, kind: true, expiresAt: true, status: true, earner: { select: { name: true, phone: true } }, product: { select: { name: true } } } }),
    db.earner.count({ where: { organizationId: u.organizationId, status: "ACTIVE" } }),
  ]);
  return {
    partners,
    applications: apps.map((a) => ({ ...a, type: typeLabel(a.typeKey) })),
    inquiries: inquiries.map((i) => ({ ...i, type: i.interestedType ? typeLabel(i.interestedType) : null })),
    certificates: certs.map((c) => ({ id: c.id, partner: c.earner.name, phone: c.earner.phone, solution: c.product.name, expiresAt: c.expiresAt, expired: certificateStatus(c, now) === "EXPIRED" })),
  };
}

// Reject an application (the applicant is emailed the reason) or mark an inquiry replied or closed. Approving sets the
// partner's type, rate and Solutions, so it stays on the website.
export async function partnerAct(db: Db, u: StaffCaller, a: { op: "reject"; id: string; reason: string } | { op: "inquiry"; id: string; status: string; note?: string }): Promise<{ audit: AuditEntry; message: string }> {
  need(u, "partners.manage");
  if (a.op === "reject") {
    await rejectApplication(db, { organizationId: u.organizationId, applicationId: a.id, actorId: u.id, reason: a.reason });
    return { audit: { action: "partner.reject", entity: "PartnerApplication", entityId: a.id, after: { reason: a.reason.trim() } }, message: "Rejected. The applicant was emailed your reason." };
  }
  const { before, after } = await updateInquiry(db, { organizationId: u.organizationId, id: a.id, status: a.status, note: a.note ?? "", actorId: u.id });
  return { audit: { action: "partner.inquiry.update", entity: "PartnerInquiry", entityId: a.id, after: { from: before.status, status: after.status } }, message: "Saved." };
}

// ---------- Me: payslips, commissions, expense vouchers ----------

// Only my own lines, and only once the run has been approved (as the website's My payslips).
export async function myPayslips(db: Db, u: StaffCaller) {
  need(u, "self.payslip");
  const items = await db.payrollItem.findMany({ where: { userId: u.id, run: { organizationId: u.organizationId, status: { in: ["APPROVED", "POSTED", "PAID"] } } }, include: { run: { select: { period: true, currency: true, status: true } } }, orderBy: { run: { period: "desc" } }, take: 24 });
  return items.map((i) => ({
    id: i.id, period: i.run.period, currency: i.run.currency, status: i.run.status, workingDays: i.workingDays, unpaidDays: i.unpaidDays.toString(),
    basic: i.basic.toString(), allowance: i.allowance.toString(), bonus: i.bonus.toString(), commission: i.commission.toString(), unpaidDeduction: i.unpaidDeduction.toString(),
    gross: i.gross.toString(), tax: i.tax.toString(), net: i.net.toString(),
  }));
}

export async function myCommissions(db: Db, u: StaffCaller) {
  need(u, "commissions.own");
  const s = await statementFor(db, u.organizationId, u.id);
  return {
    totals: [...s.totals].map(([currency, t]) => ({ currency, waiting: t.earned.toString(), approved: t.approved.toString(), paid: t.paid.toString() })),
    entries: s.entries.slice(0, 30).map((e) => ({ id: e.id, status: e.status, amount: e.amount.toString(), currency: e.currency, client: e.clientName, invoice: e.invoiceNumber, at: e.createdAt })),
  };
}

export async function myVouchers(db: Db, u: StaffCaller) {
  need(u, "self.expense");
  const [rows, accounts] = await Promise.all([
    db.expenseVoucher.findMany({ where: { organizationId: u.organizationId, submittedById: u.id }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, number: true, date: true, payee: true, description: true, amount: true, currency: true, status: true, decisionNote: true } }),
    db.account.findMany({ where: { organizationId: u.organizationId, active: true, type: { in: ["OPEX", "DIRECT_COST", "OTHER_EXPENSE"] } }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
  ]);
  return { rows: rows.map((v) => ({ ...v, amount: v.amount.toString() })), accounts, currencies: ["PKR", "USD", "AED", "GBP"] };
}

// Submit a voucher from the phone through the same service and with the same notice to reviewers as the website.
export async function submitVoucherFromPhone(db: Db, u: StaffCaller, p: { date: string; payee: string; description: string; justification?: string; expenseAccountId: string; currency: string; amount: string }): Promise<{ audit: AuditEntry; message: string; id: string }> {
  need(u, "self.expense");
  if (!["PKR", "USD", "AED", "GBP"].includes(p.currency)) throw new MobileStaffError("Choose a currency.");
  const v = await submitVoucher(db, { organizationId: u.organizationId, submittedById: u.id, ...p, amount: p.amount.trim() });
  await notifyPermission(db, u.organizationId, "expenses.review", { kind: "expense.submitted", title: `New expense voucher ${v.number}`, body: `${v.payee}: ${v.amount.toString()} ${v.currency}`, link: `/expenses/${v.id}`, dedupeKey: `expense-submitted:${v.id}` }, u.id);
  return { id: v.id, audit: { action: "expense.submit", entity: "ExpenseVoucher", entityId: v.id, after: { number: v.number, amount: v.amount.toString(), currency: v.currency } }, message: `Sent as ${v.number}. Finance has been told.` };
}
