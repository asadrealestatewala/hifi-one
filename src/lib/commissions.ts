// Commissions and bonuses.
// A salesperson earns a percentage of the revenue (before tax) on money actually received from clients they converted.
// Each payment allocation can earn at most one commission (database-unique), and only payments made after the rule
// was set count, so changing a rate never rewrites history. Payout is a two-step approval by someone other than the
// earner, and both steps are journal entries: approval accrues the cost (Dr commissions expense, Cr payroll payable),
// payment settles it (Dr payroll payable, Cr bank), either here or through a payroll run in the same currency
// (src/lib/payroll.ts), which claims the entry so it can only be paid once.
import type { PrismaClient } from "@prisma/client";
import { postJournal } from "./accounting";
import { dec, LedgerError, round2 } from "./ledger-math";
import { CURRENCIES } from "./money";

export class CommissionError extends Error {}
type Db = PrismaClient;

export async function setRule(db: Db, p: { organizationId: string; userId: string; ratePercent: string; active: boolean; actorId: string }) {
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(p.ratePercent.trim()) || dec(p.ratePercent).gt(50)) throw new CommissionError("Enter a rate between 0 and 50 percent with up to two decimals.");
  const u = await db.user.findFirst({ where: { id: p.userId, organizationId: p.organizationId, userType: "EMPLOYEE", active: true } });
  if (!u) throw new CommissionError("Choose an active staff member.");
  const rate = p.ratePercent.trim();
  const before = await db.commissionRule.findUnique({ where: { organizationId_userId: { organizationId: p.organizationId, userId: p.userId } } });
  // A rate change restarts the clock so only later payments use the new rate
  const rule = await db.commissionRule.upsert({
    where: { organizationId_userId: { organizationId: p.organizationId, userId: p.userId } },
    update: { ratePercent: rate, active: p.active, updatedById: p.actorId, ...(before && (!before.ratePercent.eq(rate) || (!before.active && p.active)) ? { createdAt: new Date() } : {}) },
    create: { organizationId: p.organizationId, userId: p.userId, ratePercent: rate, active: p.active, updatedById: p.actorId },
  });
  return { rule, before };
}

export const COMMISSION_ROLES = ["SALES_AGENT", "SALES_MANAGER"] as const;
export const ROLE_LABEL: Record<string, string> = { SALES_AGENT: "Sales agent", SALES_MANAGER: "Sales manager", BDE: "BDE", DEPLOYMENT_AGENT: "Deployment Agent" };

// The rate a campaign or product pays each role (for example 3% digital marketing, 5% Agentify ERP). Changing a rate restarts the clock
// so only payments received afterwards use the new one.
// firstPaymentOnly: the rate is paid once per client, on the first invoice the client paid, never on later months.
export async function setCampaignRate(db: Db, p: { organizationId: string; campaignId: string; role: string; ratePercent: string; active: boolean; firstPaymentOnly?: boolean; actorId: string }) {
  if (!(COMMISSION_ROLES as readonly string[]).includes(p.role)) throw new CommissionError("Choose sales agent or sales manager.");
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(p.ratePercent.trim()) || dec(p.ratePercent).gt(50)) throw new CommissionError("Enter a rate between 0 and 50 percent with up to two decimals.");
  if (!(await db.campaign.findFirst({ where: { id: p.campaignId, organizationId: p.organizationId } }))) throw new CommissionError("Choose a campaign.");
  const rate = p.ratePercent.trim();
  const key = { campaignId_role: { campaignId: p.campaignId, role: p.role } };
  const before = await db.campaignCommissionRate.findUnique({ where: key });
  const row = await db.campaignCommissionRate.upsert({
    where: key,
    update: { ratePercent: rate, active: p.active, firstPaymentOnly: Boolean(p.firstPaymentOnly), updatedById: p.actorId, ...(before && (!before.ratePercent.eq(rate) || (!before.active && p.active)) ? { effectiveFrom: new Date() } : {}) },
    create: { organizationId: p.organizationId, campaignId: p.campaignId, role: p.role, ratePercent: rate, active: p.active, firstPaymentOnly: Boolean(p.firstPaymentOnly), updatedById: p.actorId },
  });
  return { row, before };
}

export type CampaignRateRow = { campaignId: string; campaign: string; category: string | null; agent: string | null; manager: string | null; agentOnce: boolean; managerOnce: boolean };

// What each campaign pays, for showing to sales staff. Only active rates; a campaign with none is left out.
export async function campaignRates(db: Db, organizationId: string): Promise<CampaignRateRow[]> {
  const rates = await db.campaignCommissionRate.findMany({ where: { organizationId, active: true } });
  if (rates.length === 0) return [];
  const campaigns = await db.campaign.findMany({ where: { organizationId, id: { in: [...new Set(rates.map((r) => r.campaignId))] }, archivedAt: null }, include: { category: { select: { name: true } } }, orderBy: { name: "asc" } });
  return campaigns.map((c) => ({
    campaignId: c.id, campaign: c.name, category: c.category?.name ?? null,
    agent: rates.find((r) => r.campaignId === c.id && r.role === "SALES_AGENT")?.ratePercent.toString() ?? null,
    manager: rates.find((r) => r.campaignId === c.id && r.role === "SALES_MANAGER")?.ratePercent.toString() ?? null,
    agentOnce: rates.some((r) => r.campaignId === c.id && r.role === "SALES_AGENT" && r.firstPaymentOnly),
    managerOnce: rates.some((r) => r.campaignId === c.id && r.role === "SALES_MANAGER" && r.firstPaymentOnly),
  }));
}

// The person who owns a client's sales is the owner of the lead that converted into it (the latest, if several).
export async function salesOwnerOf(db: Db, organizationId: string, clientId: string): Promise<string | null> {
  return (await salesLeadOf(db, organizationId, clientId))?.owner ?? null;
}

type SalesLead = { owner: string; campaignId: string | null; productId: string | null };

async function salesLeadOf(db: Db, organizationId: string, clientId: string): Promise<SalesLead | null> {
  const lead = await db.lead.findFirst({ where: { organizationId, clientId, convertedAt: { not: null }, assignedToId: { not: null } }, orderBy: { convertedAt: "desc" }, select: { id: true, assignedToId: true, campaignId: true } });
  if (!lead) return null;
  // The product sold is the one on the prospect that was sent to the CRM as this lead, or on the demo booked for it.
  const prospect = await db.prospect.findFirst({ where: { organizationId, leadId: lead.id, productId: { not: null } }, select: { productId: true } });
  const demo = prospect ? null : await db.demoBooking.findFirst({ where: { organizationId, leadId: lead.id, productId: { not: null } }, orderBy: { createdAt: "desc" }, select: { productId: true } });
  return { owner: lead.assignedToId!, campaignId: lead.campaignId, productId: prospect?.productId ?? demo?.productId ?? null };
}

// Invoices of SaaS Solution subscriptions, whose BDE commission (src/lib/solution-commissions.ts) replaces the sales agent's share:
// invoice id → when the Solution was put on the subscription (payments recorded before that keep the old rules). Solutions whose
// BDE / Deployment Agent plan is switched off keep the old rules too.
async function solutionInvoiceStarts(db: Db, organizationId: string, invoiceIds: string[]): Promise<Map<string, Date>> {
  if (invoiceIds.length === 0) return new Map();
  const links = await db.subscriptionInvoice.findMany({ where: { invoiceId: { in: invoiceIds }, subscription: { organizationId, productId: { not: null }, productSetAt: { not: null } } }, select: { invoiceId: true, subscription: { select: { productId: true, productSetAt: true } } } });
  if (links.length === 0) return new Map();
  const off = new Set((await db.solutionPayRate.findMany({ where: { organizationId, active: false }, select: { productId: true } })).map((r) => r.productId));
  return new Map(links.filter((l) => !off.has(l.subscription.productId!)).map((l) => [l.invoiceId, l.subscription.productSetAt!]));
}

// True when the invoice is the first one a subscription ever billed (renewals are not). Other invoices are not subscription invoices at all.
async function isFirstSubscriptionInvoice(db: Db, invoiceId: string): Promise<boolean> {
  const si = await db.subscriptionInvoice.findUnique({ where: { invoiceId }, select: { subscriptionId: true, periodStart: true } });
  if (!si) return false;
  return (await db.subscriptionInvoice.count({ where: { subscriptionId: si.subscriptionId, periodStart: { lt: si.periodStart } } })) === 0;
}

// The commission a product pays each role, on the first subscription invoice only (not renewals). Changing a rate restarts the clock.
export async function setProductRate(db: Db, p: { organizationId: string; productId: string; role: string; ratePercent: string; active: boolean; actorId: string }) {
  if (!(COMMISSION_ROLES as readonly string[]).includes(p.role)) throw new CommissionError("Choose sales agent or sales manager.");
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(p.ratePercent.trim()) || dec(p.ratePercent).gt(50)) throw new CommissionError("Enter a rate between 0 and 50 percent with up to two decimals.");
  if (!(await db.saasProduct.findFirst({ where: { id: p.productId, organizationId: p.organizationId } }))) throw new CommissionError("Choose a product.");
  const rate = p.ratePercent.trim();
  const key = { productId_role: { productId: p.productId, role: p.role } };
  const before = await db.productCommissionRate.findUnique({ where: key });
  const row = await db.productCommissionRate.upsert({
    where: key,
    update: { ratePercent: rate, active: p.active, updatedById: p.actorId, ...(before && (!before.ratePercent.eq(rate) || (!before.active && p.active)) ? { effectiveFrom: new Date() } : {}) },
    create: { organizationId: p.organizationId, productId: p.productId, role: p.role, ratePercent: rate, active: p.active, updatedById: p.actorId },
  });
  return { row, before };
}

// Active product rates keyed by product, for showing on the Field Sales Team screen.
export async function productRates(db: Db, organizationId: string): Promise<Map<string, { agent: string | null; manager: string | null }>> {
  const rates = await db.productCommissionRate.findMany({ where: { organizationId, active: true } });
  const out = new Map<string, { agent: string | null; manager: string | null }>();
  for (const r of rates) {
    const cur = out.get(r.productId) ?? { agent: null, manager: null };
    if (r.role === "SALES_AGENT") cur.agent = r.ratePercent.toString(); else cur.manager = r.ratePercent.toString();
    out.set(r.productId, cur);
  }
  return out;
}

// Works out commissions for payment allocations that have none yet. Safe to run as often as you like.
// The agent who converted the client earns the converted lead's campaign rate for agents; without one, their own personal rate.
// Their manager earns the campaign's manager rate (only when the campaign has one). Each role earns at most once per payment.
export async function accrueCommissions(db: Db, p: { organizationId: string; actorId: string }) {
  const rules = await db.commissionRule.findMany({ where: { organizationId: p.organizationId, active: true } });
  const crates = await db.campaignCommissionRate.findMany({ where: { organizationId: p.organizationId, active: true } });
  const prates = await db.productCommissionRate.findMany({ where: { organizationId: p.organizationId, active: true } });
  if (rules.length === 0 && crates.length === 0 && prates.length === 0) return { created: 0 };
  const ruleBy = new Map(rules.map((r) => [r.userId, r]));
  const rateBy = new Map(crates.map((r) => [`${r.campaignId}:${r.role}`, r]));
  const done = new Set((await db.commissionEntry.findMany({ where: { organizationId: p.organizationId, allocationId: { not: null } }, select: { allocationId: true, role: true } })).map((e) => `${e.allocationId}:${e.role}`));
  const productRateBy = new Map(prates.map((r) => [`${r.productId}:${r.role}`, r]));
  const firstSubCache = new Map<string, boolean>();
  const since = new Date(Math.min(...rules.map((r) => r.createdAt.getTime()), ...crates.map((r) => r.effectiveFrom.getTime()), ...prates.map((r) => r.effectiveFrom.getTime())));
  const allocations = await db.paymentAllocation.findMany({
    where: { payment: { organizationId: p.organizationId, createdAt: { gte: since } }, invoice: { organizationId: p.organizationId } },
    include: { invoice: true, payment: { select: { createdAt: true } } },
  });
  const solutionStart = await solutionInvoiceStarts(db, p.organizationId, [...new Set(allocations.map((a) => a.invoiceId))]);
  const leadCache = new Map<string, SalesLead | null>();
  // For "first payment only" rates: the invoice the client's earliest payment went to (all of that invoice's payments count).
  const firstInvoiceCache = new Map<string, string | null>();
  const firstInvoiceOf = async (clientId: string) => {
    if (!firstInvoiceCache.has(clientId)) {
      const first = await db.paymentAllocation.findFirst({ where: { invoice: { organizationId: p.organizationId, clientId } }, orderBy: [{ payment: { date: "asc" } }, { payment: { createdAt: "asc" } }, { id: "asc" }], select: { invoiceId: true } });
      firstInvoiceCache.set(clientId, first?.invoiceId ?? null);
    }
    return firstInvoiceCache.get(clientId)!;
  };
  const managerCache = new Map<string, string | null>();
  let created = 0;
  for (const a of allocations) {
    if (!leadCache.has(a.invoice.clientId)) leadCache.set(a.invoice.clientId, await salesLeadOf(db, p.organizationId, a.invoice.clientId));
    const lead = leadCache.get(a.invoice.clientId);
    if (!lead) continue;
    const total = dec(a.invoice.total.toString());
    if (total.lte(0)) continue;
    const base = round2(dec(a.amount.toString()).mul(a.invoice.subtotal.toString()).div(total)); // the revenue share of what was paid, tax excluded
    if (!managerCache.has(lead.owner)) {
      const m = (await db.user.findFirst({ where: { id: lead.owner, organizationId: p.organizationId }, select: { managerId: true } }))?.managerId ?? null;
      managerCache.set(lead.owner, m && (await db.user.findFirst({ where: { id: m, organizationId: p.organizationId, userType: "EMPLOYEE", active: true }, select: { id: true } })) ? m : null);
    }
    // A product rate beats the campaign rate, but only on the first invoice of a subscription (never on renewals or one-off invoices).
    let useProduct = false;
    if (lead.productId && prates.some((r) => r.productId === lead.productId)) {
      if (!firstSubCache.has(a.invoiceId)) firstSubCache.set(a.invoiceId, await isFirstSubscriptionInvoice(db, a.invoiceId));
      useProduct = firstSubCache.get(a.invoiceId)!;
    }
    const agentProduct = useProduct ? productRateBy.get(`${lead.productId}:SALES_AGENT`) : undefined;
    const managerProduct = useProduct ? productRateBy.get(`${lead.productId}:SALES_MANAGER`) : undefined;
    const agentRate = agentProduct ?? (lead.campaignId ? rateBy.get(`${lead.campaignId}:SALES_AGENT`) : undefined);
    const managerRate = managerProduct ?? (lead.campaignId ? rateBy.get(`${lead.campaignId}:SALES_MANAGER`) : undefined);
    const personal = ruleBy.get(lead.owner);
    // A campaign rate set to "first payment only" pays nothing on later invoices (and the personal rate does not step in for it)
    const onceOnly = async (r: typeof agentRate) => Boolean(r && "firstPaymentOnly" in r && r.firstPaymentOnly) && (await firstInvoiceOf(a.invoice.clientId)) !== a.invoiceId;
    const agentSkipped = await onceOnly(agentRate);
    const managerSkipped = await onceOnly(managerRate);
    const shares: { role: string; userId: string; rate: string; from: Date }[] = [];
    const bdeStart = solutionStart.get(a.invoiceId);
    if (bdeStart && a.payment.createdAt >= bdeStart) { /* the BDE plan pays the person who sold this Solution subscription */ }
    else if (agentRate && agentSkipped) { /* paid on the first invoice only */ }
    else if (agentRate) shares.push({ role: "SALES_AGENT", userId: lead.owner, rate: agentRate.ratePercent.toString(), from: agentRate.effectiveFrom });
    else if (personal) shares.push({ role: "SALES_AGENT", userId: lead.owner, rate: personal.ratePercent.toString(), from: personal.createdAt });
    const mgr = managerCache.get(lead.owner);
    if (managerRate && !managerSkipped && mgr && mgr !== lead.owner) shares.push({ role: "SALES_MANAGER", userId: mgr, rate: managerRate.ratePercent.toString(), from: managerRate.effectiveFrom });
    for (const sh of shares) {
      if (done.has(`${a.id}:${sh.role}`) || a.payment.createdAt < sh.from) continue;
      const amount = round2(base.mul(sh.rate).div(100));
      if (amount.lte(0)) continue;
      const r = await db.commissionEntry.createMany({
        data: [{ organizationId: p.organizationId, userId: sh.userId, kind: "COMMISSION", role: sh.role, campaignId: (sh.role === "SALES_AGENT" ? agentRate : managerRate) && !(sh.role === "SALES_AGENT" ? agentProduct : managerProduct) ? lead.campaignId : null, allocationId: a.id, invoiceId: a.invoiceId, clientId: a.invoice.clientId, currency: a.invoice.currency, base: base.toString(), ratePercent: sh.rate, amount: amount.toString(), createdById: p.actorId }],
        skipDuplicates: true,
      });
      created += r.count;
    }
  }
  return { created };
}

export async function addBonus(db: Db, p: { organizationId: string; userId: string; amount: string; currency: string; note: string; actorId: string }) {
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(p.amount.trim()) || dec(p.amount).lte(0)) throw new CommissionError("Enter the bonus as a positive amount.");
  if (!(CURRENCIES as readonly string[]).includes(p.currency)) throw new CommissionError("Choose a supported currency.");
  if (p.note.trim().length < 3) throw new CommissionError("Say what the bonus is for.");
  if (!(await db.user.findFirst({ where: { id: p.userId, organizationId: p.organizationId, userType: "EMPLOYEE", active: true } }))) throw new CommissionError("Choose an active staff member.");
  return db.commissionEntry.create({ data: { organizationId: p.organizationId, userId: p.userId, kind: "BONUS", currency: p.currency, amount: p.amount.trim(), note: p.note.trim().slice(0, 300), createdById: p.actorId } });
}

async function transition(db: Db, id: string, organizationId: string, from: string, data: Record<string, unknown>, what: string) {
  const r = await db.commissionEntry.updateMany({ where: { id, organizationId, status: from }, data });
  if (r.count === 0) {
    const e = await db.commissionEntry.findFirst({ where: { id, organizationId }, select: { status: true } });
    if (!e) throw new CommissionError("Entry not found.");
    throw new CommissionError(`This entry is ${e.status.toLowerCase()} and cannot be ${what}.`);
  }
}

export const voidEntry = (db: Db, p: { organizationId: string; entryId: string }) => transition(db, p.entryId, p.organizationId, "EARNED", { status: "VOID" }, "voided");

async function account(tx: Parameters<Parameters<Db["$transaction"]>[0]>[0], organizationId: string, systemKey: string) {
  const a = await tx.account.findFirst({ where: { organizationId, systemKey, active: true } });
  if (!a) throw new CommissionError(`The chart of accounts is missing the ${systemKey} account.`);
  return a;
}

// Approval books the cost. The earner can never approve their own payout.
export async function approveEntry(db: Db, p: { organizationId: string; entryId: string; approverId: string; today?: string }) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "CommissionEntry" WHERE id = ${p.entryId} FOR UPDATE`;
    const e = await tx.commissionEntry.findFirst({ where: { id: p.entryId, organizationId: p.organizationId } });
    if (!e) throw new CommissionError("Entry not found.");
    if (e.status !== "EARNED") throw new CommissionError(`This entry is ${e.status.toLowerCase()} and cannot be approved.`);
    if (e.userId === p.approverId) throw new CommissionError("You cannot approve your own commission. Ask someone else.");
    if (e.payoutOn && e.payoutOn > (p.today ?? new Date().toISOString().slice(0, 10))) throw new CommissionError(`This commission is due on ${e.payoutOn}, after the Client's refund window. Approve it then.`);
    const expense = await account(tx, p.organizationId, "PAYROLL_EXPENSE");
    const payable = await account(tx, p.organizationId, "PAYROLL_PAYABLE");
    try {
      const j = await postJournal(tx, {
        organizationId: p.organizationId, date: new Date(), memo: `${e.kind === "BONUS" ? "Bonus" : "Commission"} accrued`, currency: e.currency, sourceType: "COMMISSION", sourceId: e.id,
        idempotencyKey: `commission-accrual:${e.id}`, postedById: p.approverId,
        // A refund clawback (negative line) runs the other way: it reduces the cost and what the person is owed
        lines: e.amount.isNegative()
          ? [{ accountId: payable.id, debit: e.amount.abs(), memo: e.note ?? "Commission refund" }, { accountId: expense.id, credit: e.amount.abs(), memo: e.note ?? "Commission refund" }]
          : [{ accountId: expense.id, debit: e.amount, memo: e.note ?? "Commission" }, { accountId: payable.id, credit: e.amount, memo: e.note ?? "Commission" }],
      });
      await tx.commissionEntry.update({ where: { id: e.id }, data: { status: "APPROVED", approvedById: p.approverId, approvedAt: new Date(), accrualEntryId: j.id } });
      return j;
    } catch (err) {
      if (err instanceof LedgerError) throw new CommissionError(err.message);
      throw err;
    }
  });
}

export async function payEntry(db: Db, p: { organizationId: string; entryId: string; bankAccountId: string; actorId: string }) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "CommissionEntry" WHERE id = ${p.entryId} FOR UPDATE`;
    const e = await tx.commissionEntry.findFirst({ where: { id: p.entryId, organizationId: p.organizationId } });
    if (!e) throw new CommissionError("Entry not found.");
    if (e.status !== "APPROVED") throw new CommissionError(`This entry is ${e.status.toLowerCase()} and cannot be paid.`);
    if (e.payrollRunId) throw new CommissionError("This entry is being paid through a payroll run. Delete or refresh that draft run to pay it here instead.");
    if (e.amount.isNegative()) throw new CommissionError("This is a refund taken back. It comes off the person's next payroll run in the same currency.");
    if (e.payoutOn && e.payoutOn > new Date().toISOString().slice(0, 10)) throw new CommissionError(`This commission is due on ${e.payoutOn}.`);
    const bank = await tx.bankAccount.findFirst({ where: { id: p.bankAccountId, organizationId: p.organizationId, active: true } });
    if (!bank?.ledgerAccountId) throw new CommissionError("Choose an active bank account linked to the ledger.");
    if (bank.currency !== e.currency) throw new CommissionError(`This entry is in ${e.currency}; pay it from a ${e.currency} account.`);
    const payable = await account(tx, p.organizationId, "PAYROLL_PAYABLE");
    try {
      const j = await postJournal(tx, {
        organizationId: p.organizationId, date: new Date(), memo: `${e.kind === "BONUS" ? "Bonus" : "Commission"} paid`, currency: e.currency, sourceType: "COMMISSION_PAYMENT", sourceId: e.id,
        idempotencyKey: `commission-payment:${e.id}`, postedById: p.actorId,
        lines: [{ accountId: payable.id, debit: e.amount }, { accountId: bank.ledgerAccountId, credit: e.amount }],
      });
      await tx.commissionEntry.update({ where: { id: e.id }, data: { status: "PAID", paidById: p.actorId, paidAt: new Date(), paymentEntryId: j.id } });
      return j;
    } catch (err) {
      if (err instanceof LedgerError) throw new CommissionError(err.message);
      throw err;
    }
  });
}

export async function statementFor(db: Db, organizationId: string, userId: string) {
  const entries = await db.commissionEntry.findMany({ where: { organizationId, userId, status: { not: "VOID" } }, orderBy: { createdAt: "desc" }, take: 200 });
  const totals = new Map<string, { earned: ReturnType<typeof dec>; approved: ReturnType<typeof dec>; paid: ReturnType<typeof dec> }>();
  for (const e of entries) {
    const t = totals.get(e.currency) ?? { earned: dec(0), approved: dec(0), paid: dec(0) };
    if (e.status === "EARNED") t.earned = t.earned.add(e.amount.toString());
    else if (e.status === "APPROVED") t.approved = t.approved.add(e.amount.toString());
    else if (e.status === "PAID") t.paid = t.paid.add(e.amount.toString());
    totals.set(e.currency, t);
  }
  // Names for display only: the earner sees which client and invoice each entry came from, never the client's other data.
  const clientIds = [...new Set(entries.map((e) => e.clientId).filter((x): x is string => !!x))];
  const invoiceIds = [...new Set(entries.map((e) => e.invoiceId).filter((x): x is string => !!x))];
  const [clients, invoices] = await Promise.all([
    clientIds.length ? db.client.findMany({ where: { organizationId, id: { in: clientIds } }, select: { id: true, name: true } }) : [],
    invoiceIds.length ? db.invoice.findMany({ where: { organizationId, id: { in: invoiceIds } }, select: { id: true, number: true } }) : [],
  ]);
  const clientName = new Map(clients.map((c) => [c.id, c.name]));
  const invoiceNo = new Map(invoices.map((i) => [i.id, i.number]));
  const rows = entries.map((e) => ({ ...e, clientName: e.clientId ? clientName.get(e.clientId) ?? null : null, invoiceNumber: e.invoiceId ? invoiceNo.get(e.invoiceId) ?? null : null }));
  const byClient = new Map<string, { clientName: string; currency: string; earned: ReturnType<typeof dec>; approved: ReturnType<typeof dec>; paid: ReturnType<typeof dec> }>();
  for (const e of rows) {
    if (!e.clientId) continue;
    const k = `${e.clientId}|${e.currency}`;
    const t = byClient.get(k) ?? { clientName: e.clientName ?? "Client", currency: e.currency, earned: dec(0), approved: dec(0), paid: dec(0) };
    if (e.status === "EARNED") t.earned = t.earned.add(e.amount.toString());
    else if (e.status === "APPROVED") t.approved = t.approved.add(e.amount.toString());
    else if (e.status === "PAID") t.paid = t.paid.add(e.amount.toString());
    byClient.set(k, t);
  }
  return { entries: rows, totals, byClient: [...byClient.values()] };
}
