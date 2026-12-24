import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { AGENT_KINDS, AGENT_KIND_LABEL, DEFAULT_DAILY_TARGET, listProducts, salesTeam } from "@/lib/field-visits";
import { Badge, Notice, PageHeader, SubmitButton } from "@/components/ui";
import ScreenTabs from "@/components/shell/ScreenTabs";
import { productRates } from "@/lib/commissions";
import { payRates } from "@/lib/solution-commissions";
import { CURRENCIES } from "@/lib/money";
import { saveAgentAction, saveProductAction, saveProductCommissionAction, saveSolutionPayAction } from "./actions";

export const dynamic = "force-dynamic";

// Field sales setup (decision 71): the products the teams sell, and who works which product from the office or in the field.
// Visit capture itself is the field agent's phone screen (phase 2); visit reports and demo bookings follow (phases 3 and 4).
export default async function FieldTeam({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; edit?: string }> }) {
  const user = await requirePermission("field.review");
  const sp = await searchParams;
  const canPay = user.permissions.has("commissions.manage");
  const rates = await productRates(db, user.organizationId);
  const pay = canPay ? await payRates(db, user.organizationId) : new Map();
  const [products, team, counts] = await Promise.all([
    listProducts(db, user.organizationId),
    salesTeam(db, user.organizationId),
    db.prospect.groupBy({ by: ["productId"], where: { organizationId: user.organizationId, status: { not: "DISMISSED" } }, _count: { _all: true } }),
  ]);
  const prospectCount = new Map(counts.map((c) => [c.productId, c._count._all]));
  const editing = sp.edit ? products.find((p) => p.id === sp.edit) ?? null : null;
  const productName = new Map(products.map((p) => [p.id, p.name]));

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader tabs={<ScreenTabs group="crm-prospector" current="/leads/prospector/field-team" />} title="Prospector" subtitle="Each solution has office agents who call and field agents who visit businesses. A prospect belongs to one solution, and the same business can be a prospect for another solution, but never twice for the same one." actions={<><Link className="btn" href="/leads/prospector/field-team/visits">Visit reports</Link><Link className="btn-ghost" href="/leads/prospector">Back to Prospector</Link></>} />
      {sp.ok && <Notice kind="ok">{sp.ok}</Notice>}
      {sp.error && <Notice kind="error">{sp.error}</Notice>}

      <section className="space-y-3" aria-labelledby="products-h">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 id="products-h" className="font-semibold">Solutions</h2><span className="text-xs text-muted">{products.length} solution{products.length === 1 ? "" : "s"}</span></div>
        {products.length > 0 && <div className="card !p-0 overflow-x-auto"><table className="w-full text-sm">
          <thead className="text-left text-xs text-muted"><tr><th className="py-2 pl-4 pr-4">Solution</th><th className="pr-4">A prospect is a</th><th className="pr-4">Daily visit target</th><th className="pr-4">Prospects</th><th className="pr-4">Commission (agent / manager)</th><th className="pr-4">Status</th><th className="pr-4"></th></tr></thead>
          <tbody>{products.map((p) => (
            <tr key={p.id} className="border-t border-border">
              <td className="py-2 pl-4 pr-4"><Link className="font-medium text-primary hover:underline" href={`/leads/prospector/field-team/${p.id}`}>{p.name}</Link><p className="text-xs text-muted">{p.code}{p.website ? ` · ${p.website.replace(/^https?:\/\//, "")}` : ""}</p></td>
              <td className="pr-4">{p.businessLabel}</td>
              <td className="pr-4">{p.dailyVisitTarget} a day</td>
              <td className="pr-4">{prospectCount.get(p.id) ?? 0}</td>
              <td className="pr-4">{rates.get(p.id)?.agent || rates.get(p.id)?.manager ? `${rates.get(p.id)?.agent ?? "0"}% / ${rates.get(p.id)?.manager ?? "0"}%` : <span className="text-muted">none</span>}</td>
              <td className="pr-4">{p.active ? <Badge tone="success">active</Badge> : <Badge tone="neutral">off</Badge>}</td>
              <td className="py-2 pr-4 text-right"><Link className="text-primary hover:underline" href={`/leads/prospector/field-team/${p.id}`}>Details &amp; assets</Link> · <Link className="text-primary hover:underline" href={`/leads/prospector/field-team?edit=${p.id}`}>Edit</Link></td>
            </tr>
          ))}</tbody>
        </table></div>}
        {products.length === 0 && <p className="text-sm text-muted">No solutions yet. Add the first one below.</p>}

        <form action={saveProductAction} className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-3" key={editing?.id ?? "new"}>
          <h3 className="font-medium sm:col-span-2 lg:col-span-3">{editing ? `Edit ${editing.name}` : "Add a solution"}</h3>
          {editing && <input type="hidden" name="id" value={editing.id} />}
          <div><label className="label" htmlFor="p-name">Name</label><input id="p-name" name="name" className="input" required maxLength={80} defaultValue={editing?.name ?? ""} placeholder="Pharmivo" /></div>
          <div><label className="label" htmlFor="p-code">Short code</label><input id="p-code" name="code" className="input" maxLength={24} defaultValue={editing?.code ?? ""} placeholder="PHARMIVO" /><p className="mt-1 text-xs text-muted">Letters and digits. Used in lead tags.</p></div>
          <div><label className="label" htmlFor="p-label">A prospect is a</label><input id="p-label" name="businessLabel" className="input" required maxLength={60} defaultValue={editing?.businessLabel ?? ""} placeholder="Pharmacy" /></div>
          <div><label className="label" htmlFor="p-web">Website</label><input id="p-web" name="website" className="input" type="url" maxLength={200} defaultValue={editing?.website ?? ""} placeholder="https://" /></div>
          <div><label className="label" htmlFor="p-target">Daily visit target (field agents)</label><input id="p-target" name="dailyVisitTarget" className="input" type="number" min={0} max={500} defaultValue={editing?.dailyVisitTarget ?? DEFAULT_DAILY_TARGET} /></div>
          <div><label className="label" htmlFor="p-sort">Order</label><input id="p-sort" name="sortOrder" className="input" type="number" min={0} max={999} defaultValue={editing?.sortOrder ?? products.length} /></div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2 lg:col-span-3"><input type="checkbox" name="active" defaultChecked={editing ? editing.active : true} /> Active (agents can be put on it and log visits)</label>
          <div className="flex gap-3 sm:col-span-2 lg:col-span-3"><SubmitButton pendingText="Saving…">{editing ? "Save changes" : "Add solution"}</SubmitButton>{editing && <Link className="btn-ghost" href="/leads/prospector/field-team">Cancel</Link>}</div>
        </form>

        {canPay && products.length > 0 && <div className="card space-y-3">
          <div><h3 className="font-medium">Commission per solution</h3><p className="text-xs text-muted">For subscriptions without a Solution chosen on Billing (the BDE and Deployment Agent plan below replaces the sales agent share on those). Paid on the client&apos;s first subscription payment for the solution, not on renewals. It applies to the client&apos;s sales agent (the one who converted the lead) and that agent&apos;s manager, and goes through My Commissions and payroll. It wins over the campaign rate on that invoice. Leave a box empty for no commission. A changed rate applies to payments received after saving.</p></div>
          {products.map((p) => (
            <form key={p.id} action={saveProductCommissionAction} className="flex flex-wrap items-end gap-3 border-t border-border pt-3 first:border-0 first:pt-0">
              <input type="hidden" name="productId" value={p.id} />
              <p className="min-w-40 font-medium">{p.name}</p>
              <div><label className="label" htmlFor={`ca-${p.id}`}>Sales agent (%)</label><input id={`ca-${p.id}`} name="agentPercent" inputMode="decimal" className="input !w-24" defaultValue={rates.get(p.id)?.agent ?? ""} /></div>
              <div><label className="label" htmlFor={`cm-${p.id}`}>Sales manager (%)</label><input id={`cm-${p.id}`} name="managerPercent" inputMode="decimal" className="input !w-24" defaultValue={rates.get(p.id)?.manager ?? ""} /></div>
              <SubmitButton pendingText="Saving…">Save commission</SubmitButton>
            </form>
          ))}
        </div>}
        {canPay && products.length > 0 && <div className="card space-y-3" id="solution-pay">
          <div><h3 className="font-medium">BDE and Deployment Agent pay</h3><p className="text-xs text-muted">Earned from a Client&apos;s <strong>paid</strong> invoices on a Billing subscription that has this Solution chosen. The base is the monthly amount the Client paid, before tax. The BDE earns a share of the first month, a smaller share of each month after it up to the month you set, and a bonus once when a payment covers 12 months or more. The Deployment Agent earns a share when they mark the Client live and again when the month you set is paid. Caps limit what one person earns on one Client, for invoices in the cap currency (0 means no cap). Each line falls due on the payout day of the month after the money came in, once the refund window has closed, and is approved and paid from Commissions or with payroll. A credit note takes the commission back. Changes apply to lines worked out after saving.</p></div>
          {products.map((p) => { const r = pay.get(p.id)!; return (
            <form key={p.id} action={saveSolutionPayAction} className="space-y-2 border-t border-border pt-3 first:border-0 first:pt-0">
              <input type="hidden" name="productId" value={p.id} />
              <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium">{p.name}{!r.saved && <span className="ml-2 text-xs font-normal text-muted">standard rates</span>}</p><label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={r.active} /> Plan on</label></div>
              <div className="grid gap-3 sm:grid-cols-4">
                <div><label className="label" htmlFor={`bf-${p.id}`}>BDE, month 1 (%)</label><input id={`bf-${p.id}`} name="bdeFirstPct" inputMode="decimal" className="input" defaultValue={r.bdeFirstPct} /></div>
                <div><label className="label" htmlFor={`bm-${p.id}`}>BDE, each later month (%)</label><input id={`bm-${p.id}`} name="bdeMonthlyPct" inputMode="decimal" className="input" defaultValue={r.bdeMonthlyPct} /></div>
                <div><label className="label" htmlFor={`bu-${p.id}`}>BDE, up to month</label><input id={`bu-${p.id}`} name="bdeMonthlyUntil" type="number" min={1} max={24} className="input" defaultValue={r.bdeMonthlyUntil} /></div>
                <div><label className="label" htmlFor={`by-${p.id}`}>BDE, yearly upfront bonus (%)</label><input id={`by-${p.id}`} name="bdeYearlyBonusPct" inputMode="decimal" className="input" defaultValue={r.bdeYearlyBonusPct} /></div>
                <div><label className="label" htmlFor={`dg-${p.id}`}>Deployment Agent, go-live (%)</label><input id={`dg-${p.id}`} name="deployGoLivePct" inputMode="decimal" className="input" defaultValue={r.deployGoLivePct} /></div>
                <div><label className="label" htmlFor={`dr-${p.id}`}>Deployment Agent, later (%)</label><input id={`dr-${p.id}`} name="deployRetentionPct" inputMode="decimal" className="input" defaultValue={r.deployRetentionPct} /></div>
                <div><label className="label" htmlFor={`dm-${p.id}`}>…when month is paid</label><input id={`dm-${p.id}`} name="deployRetentionMonth" type="number" min={2} max={24} className="input" defaultValue={r.deployRetentionMonth} /></div>
                <div><label className="label" htmlFor={`cc-${p.id}`}>Cap currency</label><select id={`cc-${p.id}`} name="capCurrency" className="input" defaultValue={r.capCurrency}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></div>
                <div><label className="label" htmlFor={`cb-${p.id}`}>BDE cap per Client</label><input id={`cb-${p.id}`} name="capBde" inputMode="decimal" className="input" defaultValue={r.capBde} /></div>
                <div><label className="label" htmlFor={`cd-${p.id}`}>Deployment Agent cap per Client</label><input id={`cd-${p.id}`} name="capDeploy" inputMode="decimal" className="input" defaultValue={r.capDeploy} /></div>
                <div><label className="label" htmlFor={`rd-${p.id}`}>Refund window (days)</label><input id={`rd-${p.id}`} name="refundDays" type="number" min={0} max={90} className="input" defaultValue={r.refundDays} /></div>
                <div><label className="label" htmlFor={`pd-${p.id}`}>Payout day of month</label><input id={`pd-${p.id}`} name="payoutDay" type="number" min={1} max={28} className="input" defaultValue={r.payoutDay} /></div>
              </div>
              <SubmitButton pendingText="Saving…">Save pay</SubmitButton>
            </form>
          ); })}
        </div>}
      </section>

      <section className="space-y-3" aria-labelledby="team-h">
        <div><h2 id="team-h" className="font-semibold">Who works which solution</h2><p className="text-sm text-muted">Everyone who can add prospects. Field agents log visits from their phone; office agents add prospects from calls. Leave the target empty to use the solution&apos;s.</p></div>
        {team.length === 0 && <p className="card text-sm text-muted">Nobody has the permission to add prospects yet. Give the Sales Agent or Sales Manager role in Staff Directory first.</p>}
        <ul className="space-y-3">{team.map((m) => (
          <li key={m.id}>
            <form action={saveAgentAction} className="card grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <input type="hidden" name="userId" value={m.id} />
              <div className="sm:col-span-2"><p className="font-medium">{m.name}</p><p className="text-xs text-muted">{m.productId ? `${productName.get(m.productId) ?? "Solution removed"} · ${AGENT_KIND_LABEL[m.kind]}` : "Not on a solution yet"}</p></div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div><label className="label" htmlFor={`prod-${m.id}`}>Solution</label><select id={`prod-${m.id}`} name="productId" className="input" defaultValue={m.productId ?? ""}><option value="">No solution</option>{products.filter((p) => p.active || p.id === m.productId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
                <div><label className="label" htmlFor={`kind-${m.id}`}>Works</label><select id={`kind-${m.id}`} name="kind" className="input" defaultValue={m.kind}>{AGENT_KINDS.map((k) => <option key={k} value={k}>{k === "FIELD" ? "Field (visits businesses)" : "Office (cold calling)"}</option>)}</select></div>
                <div><label className="label" htmlFor={`target-${m.id}`}>Own daily target</label><input id={`target-${m.id}`} name="dailyVisitTarget" className="input" type="number" min={0} max={500} defaultValue={m.dailyVisitTarget ?? ""} placeholder={`Solution's (${m.productId ? products.find((p) => p.id === m.productId)?.dailyVisitTarget ?? DEFAULT_DAILY_TARGET : DEFAULT_DAILY_TARGET})`} /></div>
              </div>
              <div><SubmitButton pendingText="Saving…">Save</SubmitButton></div>
            </form>
          </li>
        ))}</ul>
      </section>
    </div>
  );
}
