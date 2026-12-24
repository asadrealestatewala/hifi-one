import { requirePermission } from "@/lib/auth";
import { campaignRates, statementFor } from "@/lib/commissions";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { Notice, PageHeader } from "@/components/ui";
import { mySolutionClients, stageLabel } from "@/lib/solution-commissions";
import { markLiveAction } from "./actions";

export const dynamic = "force-dynamic";

const LABEL: Record<string, string> = { EARNED: "waiting for approval", APPROVED: "approved, waiting to be paid", PAID: "paid" };

// Only ever shows the signed-in person's own entries.
export default async function MyCommissions({ searchParams }: { searchParams: Promise<{ msg?: string; error?: string }> }) {
  const user = await requirePermission("commissions.own");
  const sp = await searchParams;
  const [s, rates, mine] = await Promise.all([statementFor(db, user.organizationId, user.id), campaignRates(db, user.organizationId), mySolutionClients(db, user.organizationId, user.id)]);
  return (
    <div className="space-y-5 max-w-3xl">
      <PageHeader title="My commissions" />
      {sp.msg && <Notice kind="ok">{sp.msg}</Notice>}
      {sp.error && <Notice kind="error">{sp.error}</Notice>}
      {mine.length > 0 && (
        <section className="card space-y-2">
          <h2 className="font-semibold">Your Solution Clients</h2>
          <p className="text-xs text-muted">As BDE you earn from these Clients&apos; first months; as Deployment Agent you earn when you mark the Client live and again later. Each line below shows the day it can be paid, after the Client&apos;s refund window.</p>
          <ul className="divide-y divide-border text-sm">{mine.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span><span className="font-medium">{c.client}</span> · {c.solution}<span className="block text-xs text-muted">{[c.isBde && "BDE", c.isDeploy && "Deployment Agent"].filter(Boolean).join(" and ")} · {c.status.toLowerCase()}{c.goLiveAt ? ` · live since ${c.goLiveAt.toISOString().slice(0, 10)}` : ""}</span></span>
              {c.isDeploy && !c.goLiveAt && <form action={markLiveAction} className="flex gap-2"><input type="hidden" name="id" value={c.id} /><input name="note" maxLength={500} className="input !py-1 text-xs" placeholder="Note (optional)" aria-label={`Go-live note for ${c.client}`} /><button className="btn !py-1 text-xs">Mark live</button></form>}
            </li>
          ))}</ul>
        </section>
      )}
      {rates.length > 0 && (
        <section className="card space-y-2">
          <h2 className="font-semibold">What each campaign pays</h2>
          <p className="text-xs text-muted">Earned on the revenue (before tax) of every client you close, as the client pays. Managers earn the manager share on their team&apos;s clients.</p>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted"><tr><th className="py-1 pr-3">Campaign</th><th className="pr-3 text-right">Sales agent</th><th className="text-right">Sales manager</th></tr></thead>
            <tbody>{rates.map((r) => <tr key={r.campaignId} className="border-t border-border"><td className="py-1.5 pr-3">{r.campaign}{r.category ? <span className="text-xs text-muted"> · {r.category}</span> : null}</td><td className="pr-3 text-right font-medium">{r.agent ? `${r.agent}%` : "–"}</td><td className="text-right font-medium">{r.manager ? `${r.manager}%` : "–"}</td></tr>)}</tbody>
          </table>
        </section>
      )}
      {s.totals.size === 0 ? <div className="card text-sm text-muted">Nothing yet. Commissions appear here after clients you converted pay their invoices and a rate is set for you.</div> : (
        <div className="grid gap-3 sm:grid-cols-3">
          {[...s.totals].map(([cur, t]) => (
            <div key={cur} className="card text-sm space-y-1">
              <p className="font-semibold">{cur}</p>
              <p className="flex justify-between"><span>Waiting for approval</span><span>{formatMoney(t.earned.toString(), cur)}</span></p>
              <p className="flex justify-between"><span>Approved</span><span>{formatMoney(t.approved.toString(), cur)}</span></p>
              <p className="flex justify-between font-semibold"><span>Paid</span><span>{formatMoney(t.paid.toString(), cur)}</span></p>
            </div>
          ))}
        </div>
      )}
      {s.byClient.length > 0 && (
        <section className="card overflow-x-auto space-y-2">
          <h2 className="font-semibold">By client</h2>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted"><tr><th className="py-1 pr-3">Client</th><th className="pr-3 text-right">Waiting</th><th className="pr-3 text-right">Approved</th><th className="text-right">Paid</th></tr></thead>
            <tbody>{s.byClient.map((c) => <tr key={`${c.clientName}-${c.currency}`} className="border-t border-border"><td className="py-1.5 pr-3">{c.clientName}</td><td className="pr-3 text-right">{formatMoney(c.earned.toString(), c.currency)}</td><td className="pr-3 text-right">{formatMoney(c.approved.toString(), c.currency)}</td><td className="text-right font-medium">{formatMoney(c.paid.toString(), c.currency)}</td></tr>)}</tbody>
          </table>
        </section>
      )}
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-hover/60 text-left text-xs text-muted"><tr><th className="py-1 pr-3">Date</th><th className="pr-3">Client</th><th className="pr-3">What</th><th className="pr-3 text-right">Amount</th><th>Status</th></tr></thead>
          <tbody>
            {s.entries.map((e) => (
              <tr key={e.id} className="border-t border-border transition hover:bg-hover/50">
                <td className="py-1 pr-3">{e.createdAt.toLocaleDateString()}</td>
                <td className="pr-3">{e.clientName ?? "–"}{e.invoiceNumber ? <span className="text-xs text-muted"> · {e.invoiceNumber}</span> : null}</td>
                <td className="pr-3">{e.kind === "BONUS" ? `Bonus: ${e.note}` : e.stage ? `${e.role === "BDE" ? "BDE" : "Deployment"}: ${stageLabel(e.stage)}${e.monthNo ? `, month ${e.monthNo}` : ""} (${e.ratePercent.toString()}% of ${formatMoney(e.base, e.currency)} a month)` : `${e.role === "SALES_MANAGER" ? "Manager share: " : ""}${e.ratePercent.toString()}% of ${formatMoney(e.base, e.currency)} received`}</td>
                <td className="pr-3 text-right">{formatMoney(e.amount, e.currency)}</td><td>{LABEL[e.status] ?? e.status.toLowerCase()}{e.payoutOn && e.status !== "PAID" && <span className="block text-xs text-muted">due {e.payoutOn}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
