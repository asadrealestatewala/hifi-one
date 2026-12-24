// BDE and Deployment Agent commissions on SaaS Solution subscriptions (decision in docs/DECISIONS.md, 2026-12-24).
// The rates come from Agentify ERP's own field sales plan and can be changed per Solution on Prospector → Field Sales Team:
//   BDE               first paid month: bdeFirstPct; months 2..bdeMonthlyUntil: bdeMonthlyPct each;
//                     a payment covering 12 months or more adds bdeYearlyBonusPct once
//   Deployment Agent  go-live (marked after the Client starts using the Solution, paid once the first invoice is paid): deployGoLivePct;
//                     when month deployRetentionMonth is paid: deployRetentionPct
// Only invoices billed in Hifi One from the subscription count, and only once they are PAID. The basis is the monthly amount the
// Client actually paid: the amount paid less its tax share (after any discount or credit) divided by the months the invoice covers.
// Caps limit what one person earns on one subscription (for invoices in the cap currency). Each line carries the day it may be paid
// (payoutOn): the payout day of the month after the money came in, once the refund window has closed. When a Client is refunded,
// finance takes the commission back from Commissions (takeBackInvoice): unpaid lines are voided, the rest get a negative clawback line.
// Months are counted over every paid invoice of the subscription, but only payments recorded after the Solution was put on the
// subscription create lines, so tagging an old subscription never pays for months that were already sold.
// Free of Next.js imports so it can be tested against the database.
import type { Prisma, PrismaClient } from "@prisma/client";
import { dec, round2 } from "./ledger-math";
import { salesOwnerOf } from "./commissions";
import { CURRENCIES } from "./money";

type Db = PrismaClient;
type D = Prisma.Decimal;
export class SolutionCommissionError extends Error {}

export const SOLUTION_ROLES = ["BDE", "DEPLOYMENT_AGENT"] as const;
export const SOLUTION_ROLE_LABEL: Record<string, string> = { BDE: "BDE", DEPLOYMENT_AGENT: "Deployment Agent" };
export const STAGE_LABEL: Record<string, string> = {
  FIRST: "First paid month", MONTHLY: "Monthly payment", YEARLY_BONUS: "Yearly upfront bonus", GO_LIVE: "Go-live", RETENTION: "Still paying",
};
export const stageLabel = (stage: string | null | undefined) => !stage ? "" : stage.startsWith("CLAWBACK_") ? `Refund: ${STAGE_LABEL[stage.slice(9)] ?? stage.slice(9)}` : STAGE_LABEL[stage] ?? stage;

export type PayRate = {
  bdeFirstPct: string; bdeMonthlyPct: string; bdeMonthlyUntil: number; bdeYearlyBonusPct: string;
  deployGoLivePct: string; deployRetentionPct: string; deployRetentionMonth: number;
  capCurrency: string; capBde: string; capDeploy: string; refundDays: number; payoutDay: number; active: boolean;
};
export const DEFAULT_PAY_RATE: PayRate = {
  bdeFirstPct: "50", bdeMonthlyPct: "10", bdeMonthlyUntil: 6, bdeYearlyBonusPct: "50", deployGoLivePct: "25", deployRetentionPct: "25", deployRetentionMonth: 3,
  capCurrency: "PKR", capBde: "60000", capDeploy: "30000", refundDays: 14, payoutDay: 5, active: true,
};
const PCT = ["bdeFirstPct", "bdeMonthlyPct", "bdeYearlyBonusPct", "deployGoLivePct", "deployRetentionPct"] as const;
const INTS: Record<"bdeMonthlyUntil" | "deployRetentionMonth" | "refundDays" | "payoutDay", [number, number, string]> = {
  bdeMonthlyUntil: [1, 24, "BDE monthly share until month"], deployRetentionMonth: [2, 24, "Deployment Agent second payment month"], refundDays: [0, 90, "Refund window (days)"], payoutDay: [1, 28, "Payout day"],
};

type RateRow = { bdeFirstPct: D; bdeMonthlyPct: D; bdeMonthlyUntil: number; bdeYearlyBonusPct: D; deployGoLivePct: D; deployRetentionPct: D; deployRetentionMonth: number; capCurrency: string; capBde: D; capDeploy: D; refundDays: number; payoutDay: number; active: boolean };
const shape = (r: RateRow): PayRate => ({
  bdeFirstPct: r.bdeFirstPct.toString(), bdeMonthlyPct: r.bdeMonthlyPct.toString(), bdeMonthlyUntil: r.bdeMonthlyUntil, bdeYearlyBonusPct: r.bdeYearlyBonusPct.toString(),
  deployGoLivePct: r.deployGoLivePct.toString(), deployRetentionPct: r.deployRetentionPct.toString(), deployRetentionMonth: r.deployRetentionMonth,
  capCurrency: r.capCurrency, capBde: r.capBde.toString(), capDeploy: r.capDeploy.toString(), refundDays: r.refundDays, payoutDay: r.payoutDay, active: r.active,
});

/** Every Solution's rates (the defaults where none were saved), keyed by product id. */
export async function payRates(db: Db, organizationId: string): Promise<Map<string, PayRate & { saved: boolean }>> {
  const [products, rows] = await Promise.all([
    db.saasProduct.findMany({ where: { organizationId }, select: { id: true } }),
    db.solutionPayRate.findMany({ where: { organizationId } }),
  ]);
  const saved = new Map(rows.map((r) => [r.productId, r]));
  return new Map(products.map((p) => { const r = saved.get(p.id); return [p.id, r ? { ...shape(r), saved: true } : { ...DEFAULT_PAY_RATE, saved: false }]; }));
}

export async function setPayRate(db: Db, p: { organizationId: string; productId: string; input: Partial<Record<keyof PayRate, string | boolean>>; actorId: string }) {
  if (!(await db.saasProduct.findFirst({ where: { id: p.productId, organizationId: p.organizationId } }))) throw new SolutionCommissionError("Choose a Solution.");
  const before = await db.solutionPayRate.findUnique({ where: { productId: p.productId } });
  const cur = before ? shape(before) : DEFAULT_PAY_RATE;
  const v = (k: keyof PayRate) => { const x = p.input[k]; return x === undefined || x === "" ? String(cur[k]) : String(x).trim(); };
  const data: Record<string, unknown> = {};
  for (const k of PCT) {
    const s = v(k);
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(s) || dec(s).gt(200)) throw new SolutionCommissionError("Enter each percentage between 0 and 200, with up to two decimals.");
    data[k] = s;
  }
  for (const [k, [lo, hi, label]] of Object.entries(INTS)) {
    const s = v(k as keyof PayRate);
    if (!/^\d{1,3}$/.test(s) || Number(s) < lo || Number(s) > hi) throw new SolutionCommissionError(`${label} must be between ${lo} and ${hi}.`);
    data[k] = Number(s);
  }
  for (const k of ["capBde", "capDeploy"] as const) {
    const s = v(k);
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(s)) throw new SolutionCommissionError("Enter each cap as an amount (0 for no cap).");
    data[k] = s;
  }
  const currency = v("capCurrency").toUpperCase();
  if (!(CURRENCIES as readonly string[]).includes(currency)) throw new SolutionCommissionError("Choose a supported currency for the caps.");
  data.capCurrency = currency;
  data.active = p.input.active === undefined ? cur.active : p.input.active === true || p.input.active === "on";
  const row = await db.solutionPayRate.upsert({
    where: { productId: p.productId },
    update: { ...data, updatedById: p.actorId },
    create: { ...data, productId: p.productId, organizationId: p.organizationId, updatedById: p.actorId },
  });
  return { row: shape(row), before: before ? shape(before) : null };
}

// ---------------------------------------------------------------- who earns on a subscription
const isStaff = async (db: Db, organizationId: string, id: string) => !!(await db.user.findFirst({ where: { id, organizationId, userType: "EMPLOYEE", active: true }, select: { id: true } }));

/** Puts a Solution, BDE and Deployment Agent on a subscription. Empty BDE: the owner of the lead that converted the Client. */
export async function setSubscriptionSolution(db: Db, p: { organizationId: string; subscriptionId: string; productId: string | null; bdeUserId: string | null; deploymentAgentId: string | null }) {
  const s = await db.subscription.findFirst({ where: { id: p.subscriptionId, organizationId: p.organizationId } });
  if (!s) throw new SolutionCommissionError("Subscription not found.");
  if (p.productId && !(await db.saasProduct.findFirst({ where: { id: p.productId, organizationId: p.organizationId } }))) throw new SolutionCommissionError("Choose a Solution.");
  for (const id of [p.bdeUserId, p.deploymentAgentId]) if (id && !(await isStaff(db, p.organizationId, id))) throw new SolutionCommissionError("Choose active staff members for the BDE and Deployment Agent.");
  if (!p.productId && (p.bdeUserId || p.deploymentAgentId)) throw new SolutionCommissionError("Choose the Solution first.");
  const changedProduct = (p.productId ?? null) !== (s.productId ?? null);
  const row = await db.subscription.update({
    where: { id: s.id },
    data: {
      productId: p.productId, bdeUserId: p.bdeUserId, deploymentAgentId: p.deploymentAgentId,
      ...(changedProduct ? { productSetAt: p.productId ? new Date() : null } : {}),
    },
  });
  return { before: { productId: s.productId, bdeUserId: s.bdeUserId, deploymentAgentId: s.deploymentAgentId }, row };
}

/** The Deployment Agent (or a manager) says the Client is using the Solution. Marked once; it cannot be undone here. */
export async function markGoLive(db: Db, p: { organizationId: string; subscriptionId: string; actorId: string; note?: string | null; manager: boolean; at?: Date }) {
  const s = await db.subscription.findFirst({ where: { id: p.subscriptionId, organizationId: p.organizationId } });
  if (!s || !s.productId) throw new SolutionCommissionError("Subscription not found.");
  if (!p.manager && s.deploymentAgentId !== p.actorId) throw new SolutionCommissionError("Only the Client's Deployment Agent can mark it live.");
  if (s.goLiveAt) throw new SolutionCommissionError("This Client is already marked live.");
  return db.subscription.update({ where: { id: s.id }, data: { goLiveAt: p.at ?? new Date(), goLiveById: p.actorId, goLiveNote: p.note?.trim().slice(0, 500) || null } });
}

// ---------------------------------------------------------------- dates
const ymd = (d: Date) => d.toISOString().slice(0, 10);
/** The payout day of the month after the money came in, pushed one month at a time until the refund window has closed. */
export function payoutDate(earned: Date, refundDays: number, payoutDay: number): string {
  const windowEnds = ymd(new Date(Date.parse(`${ymd(earned)}T00:00:00Z`) + refundDays * 86_400_000));
  let y = earned.getUTCFullYear(), m = earned.getUTCMonth() + 1; // the month after
  for (;;) {
    if (m > 11) { y++; m = 0; }
    const d = `${y}-${String(m + 1).padStart(2, "0")}-${String(payoutDay).padStart(2, "0")}`;
    if (d >= windowEnds) return d;
    m++;
  }
}
const MONTHS: Record<string, number> = { MONTHLY: 1, QUARTERLY: 3, ANNUAL: 12 };

// ---------------------------------------------------------------- working out the lines
type Line = { userId: string; role: string; stage: string; monthNo: number; base: D; pct: string; earned: Date; invoiceId: string };

/**
 * Works out BDE and Deployment Agent lines for every Solution subscription, and takes commission back for credited invoices.
 * Safe to run as often as you like: each line is unique per subscription, role, stage and month.
 */
export async function accrueSolutionCommissions(db: Db, p: { organizationId: string; actorId: string }) {
  const subs = await db.subscription.findMany({ where: { organizationId: p.organizationId, productId: { not: null } }, include: { product: { select: { name: true } } } });
  if (subs.length === 0) return { created: 0 };
  const rates = await payRates(db, p.organizationId);
  let created = 0;
  for (const s of subs) {
    const rate = rates.get(s.productId!);
    if (!rate || !rate.active) continue;
    const bde = s.bdeUserId ?? (await salesOwnerOf(db, p.organizationId, s.clientId));
    const links = await db.subscriptionInvoice.findMany({ where: { subscriptionId: s.id }, orderBy: { periodStart: "asc" }, select: { invoiceId: true } });
    const invoices = links.length === 0 ? [] : await db.invoice.findMany({
      where: { id: { in: links.map((l) => l.invoiceId) }, organizationId: p.organizationId, status: "PAID" },
      include: { allocations: { include: { payment: { select: { date: true, createdAt: true } } } } },
    });
    const byId = new Map(invoices.map((i) => [i.id, i]));
    const lines: Line[] = [];
    let monthsBefore = 0, firstPaid: { base: D; earned: Date; invoiceId: string } | null = null;
    for (const l of links) {
      const inv = byId.get(l.invoiceId);
      if (!inv || inv.allocations.length === 0) continue;
      const months = MONTHS[s.interval] ?? 1;
      // What the Client actually paid, before tax (credit notes and write-offs before payment lower it), spread over the months covered
      const paidNet = dec(inv.total.toString()).gt(0) ? dec(inv.amountPaid.toString()).mul(inv.subtotal.toString()).div(inv.total.toString()) : dec(0);
      const base = round2(paidNet.div(months));
      const earned = new Date(Math.max(...inv.allocations.map((a) => a.payment.date.getTime())));
      const recorded = new Date(Math.max(...inv.allocations.map((a) => a.payment.createdAt.getTime())));
      firstPaid ??= { base, earned, invoiceId: inv.id };
      const counts = !!s.productSetAt && recorded >= s.productSetAt && base.gt(0);
      if (counts && bde) {
        for (let k = 1; k <= months; k++) {
          const m = monthsBefore + k;
          if (m === 1) lines.push({ userId: bde, role: "BDE", stage: "FIRST", monthNo: 1, base, pct: rate.bdeFirstPct, earned, invoiceId: inv.id });
          else if (m <= rate.bdeMonthlyUntil) lines.push({ userId: bde, role: "BDE", stage: "MONTHLY", monthNo: m, base, pct: rate.bdeMonthlyPct, earned, invoiceId: inv.id });
        }
        if (months >= 12) lines.push({ userId: bde, role: "BDE", stage: "YEARLY_BONUS", monthNo: 0, base, pct: rate.bdeYearlyBonusPct, earned, invoiceId: inv.id });
      }
      const rm = rate.deployRetentionMonth;
      if (counts && s.deploymentAgentId && rm > monthsBefore && rm <= monthsBefore + months) {
        lines.push({ userId: s.deploymentAgentId, role: "DEPLOYMENT_AGENT", stage: "RETENTION", monthNo: rm, base, pct: rate.deployRetentionPct, earned, invoiceId: inv.id });
      }
      monthsBefore += months;
    }
    if (s.deploymentAgentId && s.goLiveAt && firstPaid && firstPaid.base.gt(0)) {
      const earned = new Date(Math.max(s.goLiveAt.getTime(), firstPaid.earned.getTime()));
      lines.push({ userId: s.deploymentAgentId, role: "DEPLOYMENT_AGENT", stage: "GO_LIVE", monthNo: 0, base: firstPaid.base, pct: rate.deployGoLivePct, earned, invoiceId: firstPaid.invoiceId });
    }
    if (lines.length === 0) continue;
    const existing = await db.commissionEntry.findMany({ where: { subscriptionId: s.id }, select: { userId: true, role: true, stage: true, monthNo: true, amount: true, status: true } });
    const have = new Set(existing.map((e) => `${e.role}:${e.stage}:${e.monthNo}`));
    // Caps count what each person has earned on this subscription (refunds give the room back)
    const earnedSoFar = new Map<string, D>();
    for (const e of existing) if (e.status !== "VOID") earnedSoFar.set(`${e.userId}:${e.role}`, (earnedSoFar.get(`${e.userId}:${e.role}`) ?? dec(0)).add(e.amount.toString()));
    for (const ln of lines.sort((a, b) => a.earned.getTime() - b.earned.getTime() || a.monthNo - b.monthNo)) {
      if (have.has(`${ln.role}:${ln.stage}:${ln.monthNo}`)) continue;
      const inv = byId.get(ln.invoiceId)!;
      let amount = round2(ln.base.mul(ln.pct).div(100));
      const capRaw = ln.role === "BDE" ? rate.capBde : rate.capDeploy;
      const capped = inv.currency === rate.capCurrency && dec(capRaw).gt(0);
      const key = `${ln.userId}:${ln.role}`;
      if (capped) amount = minDec(amount, dec(capRaw).sub(earnedSoFar.get(key) ?? 0));
      if (amount.lte(0)) continue;
      const r = await db.commissionEntry.createMany({
        data: [{
          organizationId: p.organizationId, userId: ln.userId, kind: "COMMISSION", role: ln.role, subscriptionId: s.id, stage: ln.stage, monthNo: ln.monthNo,
          invoiceId: ln.invoiceId, clientId: s.clientId, currency: inv.currency, base: ln.base.toString(), ratePercent: ln.pct, amount: amount.toString(),
          payoutOn: payoutDate(ln.earned, rate.refundDays, rate.payoutDay), createdById: p.actorId,
          note: `${s.product?.name ?? "Solution"}: ${STAGE_LABEL[ln.stage]}${ln.monthNo > 0 ? `, month ${ln.monthNo}` : ""}${capped && amount.lt(round2(ln.base.mul(ln.pct).div(100))) ? " (capped)" : ""}`,
        }],
        skipDuplicates: true,
      });
      if (r.count) { created += r.count; earnedSoFar.set(key, (earnedSoFar.get(key) ?? dec(0)).add(amount)); have.add(`${ln.role}:${ln.stage}:${ln.monthNo}`); }
    }
  }
  return { created };
}
const minDec = (a: D, b: D) => (a.lt(b) ? a : round2(b));

/**
 * The Client was refunded for an invoice (Hifi One has no refund of a paid invoice, so finance records it here): every BDE and
 * Deployment Agent line from that invoice is taken back. Unpaid lines are voided; approved or paid ones get a negative clawback line,
 * which comes off the person's next payroll. Voided lines are never worked out again.
 */
export async function takeBackInvoice(db: Db, p: { organizationId: string; invoiceNumber: string; reason: string; actorId: string; today: string }) {
  if (p.reason.trim().length < 3) throw new SolutionCommissionError("Say why the commission is taken back.");
  const inv = await db.invoice.findFirst({ where: { organizationId: p.organizationId, number: p.invoiceNumber.trim() }, select: { id: true, number: true } });
  if (!inv) throw new SolutionCommissionError("No invoice with that number.");
  const lines = await db.commissionEntry.findMany({ where: { organizationId: p.organizationId, invoiceId: inv.id, role: { in: [...SOLUTION_ROLES] }, status: { not: "VOID" }, NOT: { stage: { startsWith: "CLAWBACK_" } } } });
  if (lines.length === 0) throw new SolutionCommissionError(`Invoice ${inv.number} has no BDE or Deployment Agent commission to take back.`);
  const done = new Set((await db.commissionEntry.findMany({ where: { organizationId: p.organizationId, invoiceId: inv.id, stage: { startsWith: "CLAWBACK_" } }, select: { role: true, stage: true, monthNo: true } })).map((e) => `${e.role}:${e.stage!.slice(9)}:${e.monthNo}`));
  const why = p.reason.trim().slice(0, 200);
  let voided = 0, clawedBack = 0;
  for (const l of lines) {
    if (l.status === "EARNED" && !l.payrollRunId) {
      const r = await db.commissionEntry.updateMany({ where: { id: l.id, status: "EARNED", payrollRunId: null }, data: { status: "VOID", note: `${l.note ?? ""} (Client refunded: ${why})`.trim().slice(0, 300) } });
      if (r.count) { voided++; continue; }
    }
    if (done.has(`${l.role}:${l.stage}:${l.monthNo}`)) continue;
    const r = await db.commissionEntry.createMany({
      data: [{
        organizationId: p.organizationId, userId: l.userId, kind: "COMMISSION", role: l.role, subscriptionId: l.subscriptionId, stage: `CLAWBACK_${l.stage}`, monthNo: l.monthNo,
        invoiceId: l.invoiceId, clientId: l.clientId, currency: l.currency, base: l.base.toString(), ratePercent: l.ratePercent.toString(), amount: dec(l.amount.toString()).neg().toString(),
        payoutOn: p.today, createdById: p.actorId, note: `Client refunded (${why}): ${l.note ?? stageLabel(l.stage)}`.slice(0, 300),
      }],
      skipDuplicates: true,
    });
    clawedBack += r.count;
  }
  return { invoice: inv.number, voided, clawedBack };
}

// ---------------------------------------------------------------- what is due
/** Lines that fall due on a day (not voided, not paid), for the owners' reminder the day before. */
export async function dueOn(db: Db, organizationId: string, date: string) {
  const rows = await db.commissionEntry.findMany({ where: { organizationId, payoutOn: date, status: { in: ["EARNED", "APPROVED"] } }, orderBy: [{ userId: "asc" }, { createdAt: "asc" }] });
  const people = new Map((await db.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.userId))] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const byPerson = new Map<string, { name: string; currency: string; total: D; lines: number }>();
  for (const r of rows) {
    const k = `${r.userId}|${r.currency}`;
    const t = byPerson.get(k) ?? { name: people.get(r.userId) ?? "Unknown", currency: r.currency, total: dec(0), lines: 0 };
    byPerson.set(k, { ...t, total: t.total.add(r.amount.toString()), lines: t.lines + 1 });
  }
  return { count: rows.length, waitingApproval: rows.filter((r) => r.status === "EARNED").length, people: [...byPerson.values()] };
}

/** The Solution subscriptions a person is the BDE or Deployment Agent of, for My commissions. */
export async function mySolutionClients(db: Db, organizationId: string, userId: string) {
  const subs = await db.subscription.findMany({
    where: { organizationId, productId: { not: null }, OR: [{ bdeUserId: userId }, { deploymentAgentId: userId }] },
    include: { client: { select: { name: true } }, product: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 200,
  });
  return subs.map((s) => ({ id: s.id, client: s.client.name, solution: s.product?.name ?? "Solution", status: s.status, isBde: s.bdeUserId === userId, isDeploy: s.deploymentAgentId === userId, goLiveAt: s.goLiveAt }));
}
