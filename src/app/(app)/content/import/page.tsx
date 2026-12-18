import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { contentClientIds } from "@/lib/content-scope";
import { PLATFORMS, PLATFORM_META } from "@/lib/content-rules";
import { PLAN_MAX_ROWS } from "@/lib/content-plan";
import { Notice, PageHeader, SubmitButton } from "@/components/ui";
import { PlatformDot } from "../PostForm";
import { importPlanAction } from "./actions";

export const dynamic = "force-dynamic";

type SP = { client?: string; owner?: string; error?: string; done?: string; created?: string; skipped?: string; errors?: string; more?: string };

export default async function ImportPlan({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requirePermission("content.manage");
  const sp = await searchParams;
  const org = user.organizationId;
  const clientIds = await contentClientIds(db, user);
  const [clients, people] = await Promise.all([
    db.client.findMany({ where: { organizationId: org, active: true, ...(clientIds ? { id: { in: clientIds } } : {}) }, orderBy: { name: "asc" }, select: { id: true, name: true, projectManagerId: true } }),
    db.user.findMany({ where: { organizationId: org, active: true, userType: "EMPLOYEE" }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const created = Number(sp.created ?? 0), skipped = Number(sp.skipped ?? 0), more = Number(sp.more ?? 0);
  const rowErrors = sp.errors ? sp.errors.split("\n") : [];
  const chosen = clients.find((c) => c.id === sp.client);
  const pm = chosen?.projectManagerId ? people.find((p) => p.id === chosen.projectManagerId) : null;

  return (
    <div className="max-w-3xl space-y-5">
      <PageHeader back={{ href: "/content", label: "Content calendar" }} title="Import a content plan"
        subtitle="Upload the plan spreadsheet. Each row becomes a planned post for the client, assigned to the maker, with its posting date, time, type, brief, Drive link and a due date to send it to the client." />
      {sp.error && <Notice kind="error">{sp.error}</Notice>}
      {sp.done && (
        <Notice kind="ok">
          {created} post{created === 1 ? "" : "s"} added{skipped ? `, ${skipped} already imported and left as they are` : ""}.{" "}
          {chosen && <Link className="underline" href={`/content?view=sheet&m=all&client=${chosen.id}`}>Open {chosen.name}&apos;s plan</Link>}
        </Notice>
      )}
      {rowErrors.length > 0 && (
        <section className="card space-y-1 text-sm" aria-label="Rows not imported">
          <h2 className="font-semibold">Rows not imported</h2>
          <ul className="list-disc pl-5 text-muted">{rowErrors.map((e, i) => <li key={i}>{e}</li>)}</ul>
          {more > 0 && <p className="text-xs text-muted">and {more} more.</p>}
          <p className="text-xs text-muted">Fix these rows in the sheet and import it again. Rows already imported are skipped.</p>
        </section>
      )}

      <form action={importPlanAction} className="card grid gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="ip-client">Client</label>
            <select id="ip-client" name="clientId" required defaultValue={sp.client ?? ""} className="input"><option value="">Choose a client</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div><label className="label" htmlFor="ip-owner">Maker (creates and uploads)</label>
            <select id="ip-owner" name="assignedToId" defaultValue={sp.owner ?? ""} className="input"><option value="">Nobody yet</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
        </div>
        <fieldset><legend className="label">Platforms for every post</legend>
          <div className="flex flex-wrap gap-2">{PLATFORMS.filter((p) => p !== "OTHER").map((p) => <label key={p} className="flex cursor-pointer items-center gap-2 rounded-full border border-border bg-surface py-1 pl-1 pr-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10"><input type="checkbox" name="platforms" value={p} defaultChecked={p === "FACEBOOK" || p === "INSTAGRAM"} className="sr-only" /><PlatformDot code={PLATFORM_META[p].code} color={PLATFORM_META[p].color} />{PLATFORM_META[p].label}</label>)}</div>
        </fieldset>
        <div><label className="label" htmlFor="ip-file">Plan file (.xlsx or .csv, up to 4 MB)</label><input id="ip-file" name="file" type="file" required accept=".xlsx,.xlsm,.csv" className="input" /></div>
        <div><SubmitButton pendingText="Importing…">Import plan</SubmitButton></div>
      </form>

      <section className="card space-y-2 text-sm">
        <h2 className="font-semibold">What the sheet needs</h2>
        <p className="text-muted">A heading row with at least <strong>Publish date</strong> and <strong>Product</strong> (or Title). These columns are used when present: #, Time (PKT), Type, Format, Idea, On-screen text, Caption first line, Drive folder, Folder link, Used in ads, Send to Client by, Notes. Other columns are ignored. Up to {PLAN_MAX_ROWS} posts per file.</p>
        <p className="text-muted">With no &ldquo;Send to Client by&rdquo; date, a post is due one week before it goes out. The maker gets one notification for the whole import, and a task per post in the client&apos;s project.</p>
        <p className="text-muted">After making a post, the maker adds the file on the post page. {chosen ? (pm ? <>{pm.name} is {chosen.name}&apos;s project manager and can send it to the client in one click.</> : <>{chosen.name} has no project manager set, so posts go through internal review by someone other than the author first.</>) : "The client's project manager sends it to the client in one click."}</p>
      </section>
    </div>
  );
}
