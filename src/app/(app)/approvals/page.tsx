import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { pendingApprovals, summarise, waitingFor } from "@/lib/approvals";
import Icon from "@/components/shell/Icon";
import { Empty, Notice, PageHeader, SubmitButton } from "@/components/ui";
import ConfirmButton from "@/components/ui/ConfirmButton";
import { approveLeaveRequest, rejectLeaveRequest } from "../hr/leave/actions";
import { decideSiteVisitAction } from "../me/visits/actions";

export const dynamic = "force-dynamic";

// One list of everything waiting for a decision from the reader. Leave and off-site days can be approved or declined
// right here: the buttons call the same actions as the HR screens, so there is still one writer per fact. Everything
// else (money, lead wins, new staff) links to the screen that owns the decision.
export default async function Approvals({ searchParams }: { searchParams: Promise<{ ok?: string; msg?: string; error?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const canDecide = user.permissions.has("leave.approve");
  const now = new Date();
  const { groups, total } = summarise(await pendingApprovals(db, user));
  const onlyMine = !user.permissions.has("attendance.view_all") && user.permissions.has("leave.approve");
  return (
    <div className="max-w-4xl space-y-5">
      <PageHeader
        title="Approvals"
        subtitle={`Everything waiting for your word, from every part of the system.${onlyMine ? " Leave and off-site days are shown for the people who report to you." : ""}`}
      />
      {sp.error && <Notice kind="error">{sp.error}</Notice>}
      {(sp.ok || sp.msg) && <Notice kind="ok">{sp.ok ?? sp.msg}</Notice>}
      {total === 0 ? (
        <Empty title="Nothing is waiting for you">When somebody asks for leave, sends a voucher or needs a decision from you, it appears here and you are notified.</Empty>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted">{total} thing{total === 1 ? "" : "s"} waiting, oldest first.</p>
          {groups.map((g) => (
            <section key={g.key} className="card !p-0">
              <header className="flex items-center gap-3 border-b border-border px-4 py-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon name={g.icon} className="h-4 w-4" /></span>
                <span className="min-w-0 flex-1"><span className="block font-semibold">{g.label} <span className="rounded-full bg-brand/10 px-2 text-xs font-semibold leading-5 text-brand">{g.count}</span></span><span className="block truncate text-xs text-muted">{g.what}</span></span>
                <Link href={g.href} className="btn-ghost whitespace-nowrap">Open</Link>
              </header>
              <ul>
                {g.rows.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-x-3 border-b border-border text-sm last:border-0">
                    <Link href={r.href} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 transition hover:bg-hover/60">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{r.who ? <strong className="font-medium">{r.who}</strong> : null}{r.who ? " · " : ""}{r.title}</span>
                        <span className="block truncate text-xs text-muted">{[r.sub, waitingFor(r.since, now)].filter(Boolean).join(" · ")}</span>
                      </span>
                      {!(canDecide && (g.key === "leave" || g.key === "visits")) && <Icon name="chevron" className="h-4 w-4 text-muted" />}
                    </Link>
                    {canDecide && g.key === "leave" && (
                      <span className="flex gap-2 px-4 pb-3 sm:pb-0">
                        <form action={approveLeaveRequest}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value="/approvals" /><SubmitButton className="btn !py-1" pendingText="Saving…">Approve</SubmitButton></form>
                        <form action={rejectLeaveRequest}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value="/approvals" /><ConfirmButton className="btn-ghost !py-1" title={`Decline leave for ${r.who ?? "this person"}?`} message="They are told it was not approved." confirmLabel="Decline">Decline</ConfirmButton></form>
                      </span>
                    )}
                    {canDecide && g.key === "visits" && (
                      <span className="flex gap-2 px-4 pb-3 sm:pb-0">
                        <form action={decideSiteVisitAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="decision" value="approve" /><input type="hidden" name="returnTo" value="/approvals" /><SubmitButton className="btn !py-1" pendingText="Saving…">Approve</SubmitButton></form>
                        <form action={decideSiteVisitAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="decision" value="reject" /><input type="hidden" name="returnTo" value="/approvals" /><ConfirmButton className="btn-ghost !py-1" title="Decline this request?" message="The employee is told why." confirmLabel="Decline" reason>Decline</ConfirmButton></form>
                      </span>
                    )}
                  </li>
                ))}
                {g.count > g.rows.length && <li className="px-4 py-2 text-xs text-muted">+ {g.count - g.rows.length} more</li>}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
