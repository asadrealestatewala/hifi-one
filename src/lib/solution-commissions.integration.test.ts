import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createDraftInvoice, issueInvoice, recordPayment, trialBalance } from "./accounting";
import { CommissionError, accrueCommissions, approveEntry, payEntry, setProductRate } from "./commissions";
import { SolutionCommissionError, accrueSolutionCommissions, dueOn, markGoLive, mySolutionClients, payRates, payoutDate, setPayRate, setSubscriptionSolution, takeBackInvoice } from "./solution-commissions";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://hifi:hifi_local_dev@localhost:54329/hifi_one_test";
const db = new PrismaClient({ datasourceUrl: url });
let org: string, other: string, boss: string, bde: string, dep: string, mgr: string, bank: string, product: string, otherProduct: string, client: string, yearlyClient: string;
let n = 0;

beforeAll(async () => {
  await db.$executeRawUnsafe('TRUNCATE "SolutionPayRate","ProductCommissionRate","SubscriptionInvoice","Subscription","Prospect","SaasProduct","CampaignCommissionRate","Campaign","CommissionEntry","CommissionRule","Lead","PipelineStage","CreditNote","PaymentAllocation","Payment","InvoiceLine","Invoice","JournalLine","JournalEntry","NumberSequence","BankAccount","Account","Client","User","CompanyProfile","Organization" CASCADE');
  org = (await db.organization.create({ data: { name: "Solution Org" } })).id;
  other = (await db.organization.create({ data: { name: "Other" } })).id;
  const mk = (code: string, name: string, type: string, systemKey?: string) => db.account.create({ data: { organizationId: org, code, name, type, systemKey } });
  await mk("1200", "AR", "ASSET", "AR"); await mk("2100", "Advances", "LIABILITY", "CUSTOMER_ADVANCES"); await mk("2200", "Tax", "LIABILITY", "TAX_PAYABLE"); await mk("4000", "Revenue", "REVENUE", "REVENUE_SERVICE");
  await mk("2500", "Payroll payable", "LIABILITY", "PAYROLL_PAYABLE"); await mk("6020", "Salaries and commissions", "OPEX", "PAYROLL_EXPENSE");
  const cash = await mk("1100", "Bank PKR", "ASSET");
  bank = (await db.bankAccount.create({ data: { organizationId: org, internalName: "PKR", bankName: "B", accountHolder: "H", accountNumber: "1", currency: "PKR", isDefault: true, ledgerAccountId: cash.id } })).id;
  boss = (await db.user.create({ data: { organizationId: org, email: "boss@s.test", name: "Bea Boss", passwordHash: "x" } })).id;
  mgr = (await db.user.create({ data: { organizationId: org, email: "mgr@s.test", name: "Max Manager", passwordHash: "x" } })).id;
  bde = (await db.user.create({ data: { organizationId: org, email: "bde@s.test", name: "Rabia BDE", passwordHash: "x", managerId: mgr } })).id;
  dep = (await db.user.create({ data: { organizationId: org, email: "dep@s.test", name: "Dan Deploy", passwordHash: "x" } })).id;
  product = (await db.saasProduct.create({ data: { organizationId: org, code: "AGENTIFY", name: "Agentify ERP", businessLabel: "Real estate agency" } })).id;
  otherProduct = (await db.saasProduct.create({ data: { organizationId: other, code: "X", name: "Other org's", businessLabel: "X" } })).id;
  client = (await db.client.create({ data: { organizationId: org, name: "One World Realty", currency: "PKR" } })).id;
  yearlyClient = (await db.client.create({ data: { organizationId: org, name: "Yearly Estates", currency: "PKR" } })).id;
  // the BDE converted the Client's lead, which was a prospect for Agentify ERP
  const stage = await db.pipelineStage.create({ data: { organizationId: org, name: "Won", sortOrder: 1, isWon: true } });
  const lead = await db.lead.create({ data: { organizationId: org, stageId: stage.id, name: "L1", assignedToId: bde, clientId: client, convertedAt: new Date() } });
  await db.prospect.create({ data: { organizationId: org, placeId: "manual:1", name: "One World", productId: product, leadId: lead.id } });
});
afterAll(async () => { await db.$disconnect(); });

async function payPeriod(subscriptionId: string, clientId: string, periodStart: string, subtotal: string, paidOn: string) {
  const d = await createDraftInvoice(db, { organizationId: org, clientId, currency: "PKR", taxRate: "0", createdById: boss, lines: [{ description: "Subscription", quantity: "1", unitPrice: subtotal }] });
  const inv = await issueInvoice(db, { organizationId: org, invoiceId: d.id, actorId: boss });
  await db.subscriptionInvoice.create({ data: { subscriptionId, periodStart, invoiceId: inv.id } });
  await recordPayment(db, { organizationId: org, actorId: boss, clientId, bankAccountId: bank, amount: subtotal, date: new Date(`${paidOn}T10:00:00Z`), method: "BANK_TRANSFER", idempotencyKey: `sp-${++n}`, invoiceIds: [inv.id] });
  return (await db.invoice.findUniqueOrThrow({ where: { id: inv.id } })).number!;
}
const lines = (subscriptionId: string) => db.commissionEntry.findMany({ where: { subscriptionId }, orderBy: [{ role: "asc" }, { monthNo: "asc" }, { stage: "asc" }] });
const brief = (rows: { role: string; stage: string | null; monthNo: number | null; amount: { toString(): string } }[]) => rows.map((r) => `${r.role}:${r.stage}:${r.monthNo}:${r.amount.toString()}`);

describe("payout date", () => {
  it("is the payout day of the next month once the refund window has closed", () => {
    expect(payoutDate(new Date("2026-12-10T10:00:00Z"), 14, 5)).toBe("2027-01-05");
    expect(payoutDate(new Date("2026-12-25T10:00:00Z"), 14, 5)).toBe("2027-02-05"); // window ends 8 Jan, after the 5th
    expect(payoutDate(new Date("2026-11-30T10:00:00Z"), 0, 5)).toBe("2026-12-05");
  });
});

describe("Solution pay rates", () => {
  it("start at the Agentify ERP rates, validate, and keep organizations apart", async () => {
    const r = (await payRates(db, org)).get(product)!;
    expect([r.bdeFirstPct, r.bdeMonthlyPct, r.bdeMonthlyUntil, r.bdeYearlyBonusPct, r.deployGoLivePct, r.deployRetentionPct, r.deployRetentionMonth, r.capBde, r.capDeploy, r.refundDays, r.payoutDay, r.saved]).toEqual(["50", "10", 6, "50", "25", "25", 3, "60000", "30000", 14, 5, false]);
    await expect(setPayRate(db, { organizationId: org, productId: product, input: { bdeFirstPct: "250" }, actorId: boss })).rejects.toThrow(/between 0 and 200/);
    await expect(setPayRate(db, { organizationId: org, productId: product, input: { payoutDay: "31" }, actorId: boss })).rejects.toThrow(/Payout day/);
    await expect(setPayRate(db, { organizationId: org, productId: otherProduct, input: {}, actorId: boss })).rejects.toThrow(SolutionCommissionError);
  });

  it("only lets staff of the organization be BDE or Deployment Agent", async () => {
    const s = await db.subscription.create({ data: { organizationId: org, clientId: client, name: "x", currency: "PKR", amount: "1", startDate: "2026-12-01" } });
    const outsider = (await db.user.create({ data: { organizationId: other, email: "o@o.test", name: "Out Sider", passwordHash: "x" } })).id;
    await expect(setSubscriptionSolution(db, { organizationId: org, subscriptionId: s.id, productId: product, bdeUserId: outsider, deploymentAgentId: null })).rejects.toThrow(/active staff/);
    await expect(setSubscriptionSolution(db, { organizationId: org, subscriptionId: s.id, productId: null, bdeUserId: bde, deploymentAgentId: null })).rejects.toThrow(/Solution first/);
    await expect(setSubscriptionSolution(db, { organizationId: other, subscriptionId: s.id, productId: product, bdeUserId: null, deploymentAgentId: null })).rejects.toThrow(/not found/);
    await db.subscription.delete({ where: { id: s.id } });
  });
});

describe("BDE and Deployment Agent commission from paid subscription invoices", () => {
  let sub: string;
  it("pays the BDE 50% of month 1 and 10% of months 2 to 6, and the Deployment Agent at go-live and month 3", async () => {
    // an old Sales agent rate on the Solution: replaced by the BDE plan on this subscription; the manager share stays
    await setProductRate(db, { organizationId: org, productId: product, role: "SALES_AGENT", ratePercent: "10", active: true, actorId: boss });
    await setProductRate(db, { organizationId: org, productId: product, role: "SALES_MANAGER", ratePercent: "2", active: true, actorId: boss });
    sub = (await db.subscription.create({ data: { organizationId: org, clientId: client, name: "Agentify Pro", currency: "PKR", amount: "20000", startDate: "2026-12-01" } })).id;
    await setSubscriptionSolution(db, { organizationId: org, subscriptionId: sub, productId: product, bdeUserId: null, deploymentAgentId: dep });
    await payPeriod(sub, client, "2026-12-01", "20000", "2026-12-10");
    await accrueSolutionCommissions(db, { organizationId: org, actorId: boss });
    expect(brief(await lines(sub))).toEqual(["BDE:FIRST:1:10000"]); // BDE from the converted lead; not live yet
    const first = (await lines(sub))[0];
    expect(first.userId).toBe(bde);
    expect(first.payoutOn).toBe("2027-01-05");

    // only the Deployment Agent (or a manager) can mark it live
    await expect(markGoLive(db, { organizationId: org, subscriptionId: sub, actorId: bde, manager: false })).rejects.toThrow(/Only the Client's Deployment Agent/);
    await markGoLive(db, { organizationId: org, subscriptionId: sub, actorId: dep, manager: false, note: "Training done", at: new Date("2026-12-12T09:00:00Z") });
    await expect(markGoLive(db, { organizationId: org, subscriptionId: sub, actorId: dep, manager: false })).rejects.toThrow(/already/);
    for (const [m, d] of [["2027-01-01", "2027-01-08"], ["2027-02-01", "2027-02-03"], ["2027-03-01", "2027-03-02"], ["2027-04-01", "2027-04-02"], ["2027-05-01", "2027-05-02"], ["2027-06-01", "2027-06-02"]]) await payPeriod(sub, client, m, "20000", d);
    await accrueSolutionCommissions(db, { organizationId: org, actorId: boss });
    await accrueSolutionCommissions(db, { organizationId: org, actorId: boss }); // idempotent
    expect(brief(await lines(sub))).toEqual([
      "BDE:FIRST:1:10000", "BDE:MONTHLY:2:2000", "BDE:MONTHLY:3:2000", "BDE:MONTHLY:4:2000", "BDE:MONTHLY:5:2000", "BDE:MONTHLY:6:2000",
      "DEPLOYMENT_AGENT:GO_LIVE:0:5000", "DEPLOYMENT_AGENT:RETENTION:3:5000",
    ]);
    // the old engine: no Sales agent share on these invoices, the manager's Solution share stays
    await accrueCommissions(db, { organizationId: org, actorId: boss });
    expect(await db.commissionEntry.count({ where: { clientId: client, role: "SALES_AGENT" } })).toBe(0);
    expect(await db.commissionEntry.count({ where: { clientId: client, role: "SALES_MANAGER" } })).toBe(1);
    expect((await mySolutionClients(db, org, dep)).map((c) => [c.client, c.isDeploy, !!c.goLiveAt])).toEqual([["One World Realty", true, true]]);
  });

  it("cannot be approved or paid before its pay date, and is approved with balanced journals after it", async () => {
    const first = (await lines(sub)).find((l) => l.stage === "FIRST")!;
    await expect(approveEntry(db, { organizationId: org, entryId: first.id, approverId: boss, today: "2027-01-04" })).rejects.toThrow(/due on 2027-01-05/);
    await approveEntry(db, { organizationId: org, entryId: first.id, approverId: boss, today: "2027-01-05" });
    const due = await dueOn(db, org, "2027-01-05");
    expect(due.count).toBeGreaterThanOrEqual(1);
    const tb = await trialBalance(db, org);
    expect(tb.reduce((a, r) => a + Number(r.debit), 0)).toBeCloseTo(tb.reduce((a, r) => a + Number(r.credit), 0), 2);
  });

  it("takes back a refunded invoice: unpaid lines voided, approved lines clawed back, and never recreated", async () => {
    const firstInvoice = (await db.invoice.findUniqueOrThrow({ where: { id: (await lines(sub)).find((l) => l.stage === "FIRST")!.invoiceId! } })).number!;
    await expect(takeBackInvoice(db, { organizationId: org, invoiceNumber: firstInvoice, reason: "x", actorId: boss, today: "2027-07-01" })).rejects.toThrow(/why/);
    await expect(takeBackInvoice(db, { organizationId: other, invoiceNumber: firstInvoice, reason: "Refunded", actorId: boss, today: "2027-07-01" })).rejects.toThrow(/No invoice/);
    const r = await takeBackInvoice(db, { organizationId: org, invoiceNumber: firstInvoice, reason: "Refunded in full", actorId: boss, today: "2027-07-01" });
    expect(r).toMatchObject({ voided: 1, clawedBack: 1 }); // go-live (unapproved) voided, approved month 1 clawed back
    const clawback = await db.commissionEntry.findFirstOrThrow({ where: { subscriptionId: sub, stage: "CLAWBACK_FIRST" } });
    expect(clawback.amount.toString()).toBe("-10000");
    await expect(payEntry(db, { organizationId: org, entryId: clawback.id, bankAccountId: bank, actorId: boss })).rejects.toThrow(CommissionError);
    await approveEntry(db, { organizationId: org, entryId: clawback.id, approverId: boss, today: "2027-07-01" });
    await expect(payEntry(db, { organizationId: org, entryId: clawback.id, bankAccountId: bank, actorId: boss })).rejects.toThrow(/next payroll/);
    await accrueSolutionCommissions(db, { organizationId: org, actorId: boss });
    expect(await db.commissionEntry.count({ where: { subscriptionId: sub, stage: "GO_LIVE" } })).toBe(1); // the voided line stays voided
    const again = await takeBackInvoice(db, { organizationId: org, invoiceNumber: firstInvoice, reason: "Refunded in full", actorId: boss, today: "2027-07-01" });
    expect(again).toMatchObject({ voided: 0, clawedBack: 0 });
    const tb = await trialBalance(db, org);
    expect(tb.reduce((a, row) => a + Number(row.debit), 0)).toBeCloseTo(tb.reduce((a, row) => a + Number(row.credit), 0), 2);
  });

  it("pays months 1 to 6 and the yearly bonus from one annual payment, within the cap", async () => {
    await setPayRate(db, { organizationId: org, productId: product, input: { capBde: "100000" }, actorId: boss });
    const y = (await db.subscription.create({ data: { organizationId: org, clientId: yearlyClient, name: "Agentify yearly", currency: "PKR", amount: "240000", interval: "ANNUAL", startDate: "2026-12-01" } })).id;
    await setSubscriptionSolution(db, { organizationId: org, subscriptionId: y, productId: product, bdeUserId: bde, deploymentAgentId: null });
    await payPeriod(y, yearlyClient, "2026-12-01", "240000", "2026-12-10"); // 20,000 a month
    await accrueSolutionCommissions(db, { organizationId: org, actorId: boss });
    // 10,000 + 5 x 2,000 + 10,000 bonus = 30,000, under the 100,000 cap
    expect(brief(await lines(y))).toEqual(["BDE:YEARLY_BONUS:0:10000", "BDE:FIRST:1:10000", "BDE:MONTHLY:2:2000", "BDE:MONTHLY:3:2000", "BDE:MONTHLY:4:2000", "BDE:MONTHLY:5:2000", "BDE:MONTHLY:6:2000"]);
  });

  it("caps what one person earns on one Client", async () => {
    await setPayRate(db, { organizationId: org, productId: product, input: { capBde: "12500" }, actorId: boss });
    const c = (await db.client.create({ data: { organizationId: org, name: "Capped Co", currency: "PKR" } })).id;
    const s = (await db.subscription.create({ data: { organizationId: org, clientId: c, name: "Capped", currency: "PKR", amount: "20000", startDate: "2026-12-01" } })).id;
    await setSubscriptionSolution(db, { organizationId: org, subscriptionId: s, productId: product, bdeUserId: bde, deploymentAgentId: null });
    for (const [m, d] of [["2026-12-01", "2026-12-02"], ["2027-01-01", "2027-01-02"], ["2027-02-01", "2027-02-02"]]) await payPeriod(s, c, m, "20000", d);
    await accrueSolutionCommissions(db, { organizationId: org, actorId: boss });
    expect(brief(await lines(s))).toEqual(["BDE:FIRST:1:10000", "BDE:MONTHLY:2:2000", "BDE:MONTHLY:3:500"]);
  });

  it("does not pay for months paid before the Solution was chosen, but counts them, and stops when the plan is off", async () => {
    const c = (await db.client.create({ data: { organizationId: org, name: "Old Client", currency: "PKR" } })).id;
    const s = (await db.subscription.create({ data: { organizationId: org, clientId: c, name: "Old", currency: "PKR", amount: "10000", startDate: "2026-10-01" } })).id;
    await payPeriod(s, c, "2026-10-01", "10000", "2026-10-02");
    await setSubscriptionSolution(db, { organizationId: org, subscriptionId: s, productId: product, bdeUserId: bde, deploymentAgentId: null });
    await payPeriod(s, c, "2026-11-01", "10000", "2026-11-02");
    await accrueSolutionCommissions(db, { organizationId: org, actorId: boss });
    expect(brief(await lines(s))).toEqual(["BDE:MONTHLY:2:1000"]);
    await setPayRate(db, { organizationId: org, productId: product, input: { active: false }, actorId: boss });
    await payPeriod(s, c, "2026-12-01", "10000", "2026-12-02");
    await accrueSolutionCommissions(db, { organizationId: org, actorId: boss });
    expect(brief(await lines(s))).toEqual(["BDE:MONTHLY:2:1000"]);
  });
});
