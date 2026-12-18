import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { audit, requirePermission, toFileActor, type SessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { canSeeContentId, canSeeContentItem } from "@/lib/content-scope";
import { ContentError, editContent, transition } from "@/lib/content";
import { ContentAiError, generateImage, redoPost } from "@/lib/content-ai";
import { groupsFor, mergeTags } from "@/lib/content-hashtags";
import CaptionEditor from "../CaptionEditor";
import { isConfigured } from "@/lib/integration-keys";
import { defaultStorage } from "@/lib/storage";
import { SubmitButton } from "@/components/ui";
import { PLATFORMS, PLATFORM_META, POST_TYPES, POST_TYPE_LABEL, canTransition, captionIssues, cleanPlatformCopy, isEditable, needsComment } from "@/lib/content-rules";
import { PlatformDot } from "../PostForm";
import { STATUS_STYLE } from "../status-style";
import FilesPanel from "@/components/FilesPanel";
import { ConfirmButton, Notice } from "@/components/ui";
import DesignPanel from "./DesignPanel";
import CopyButton from "./CopyButton";
import { autoPlatforms, cancelAutoPosting, retryPublication, scheduleAutoPosting, SocialError } from "@/lib/social-meta";

export const dynamic = "force-dynamic";

// "2026-12-18" + "11:00" -> "Fri 18 Dec 2026, 11:00 AM" (the planned slot as people say it)
const whenText = (date: string | null, time: string | null) => {
  if (!date) return "No date set yet";
  const d = new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  if (!time) return d;
  const [h, m] = time.split(":").map(Number);
  return `${d}, ${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
const FOLD = "group rounded-xl border border-border bg-surface";
const FOLD_SUMMARY = "flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 hover:bg-hover/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
function FoldTitle({ title, hint }: { title: string; hint: string }) {
  return <><span className="min-w-0"><span className="font-semibold">{title}</span><span className="block truncate text-xs text-muted">{hint}</span></span><span aria-hidden className="text-muted transition group-open:rotate-180">⌄</span></>;
}

const LABEL = (s: string) => s.replace("_", " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
const back = (id: string, m: string): never => redirect(`/content/${id}?error=${encodeURIComponent(m)}`);
// Every action on this page: the post must be one this person may see (their clients, or assigned to them)
const mustSee = async (user: SessionUser, id: string) => { if (!(await canSeeContentId(db, user, id))) notFound(); };

async function move(formData: FormData) {
  "use server";
  const id = String(formData.get("id"));
  const to = String(formData.get("to"));
  const user = await requirePermission(to === "SCHEDULED" || to === "PUBLISHED" ? "content.publish" : "content.manage");
  await mustSee(user, id);
  try {
    await transition(db, { organizationId: user.organizationId, id, actor: { id: user.id, type: "STAFF" }, to, comment: String(formData.get("comment") ?? "") });
    await audit(user, { action: `content.${to.toLowerCase()}`, entity: "ContentItem", entityId: id });
  } catch (e) {
    if (e instanceof ContentError) back(id, e.message);
    throw e;
  }
  redirect(`/content/${id}`);
}

// "Post automatically": queue the approved post for the chosen Facebook and Instagram accounts
async function scheduleAuto(formData: FormData) {
  "use server";
  const user = await requirePermission("content.publish");
  const id = String(formData.get("id"));
  await mustSee(user, id);
  let when = "";
  try {
    const accounts = Object.fromEntries(["FACEBOOK", "INSTAGRAM"].map((p) => [p, String(formData.get(`acct_${p}`) ?? "")]));
    const r = await scheduleAutoPosting(db, { organizationId: user.organizationId, itemId: id, userId: user.id, accounts });
    when = r.now ? "now" : "scheduled";
    await audit(user, { action: "content.auto_schedule", entity: "ContentItem", entityId: id, after: { accounts, scheduledFor: r.scheduledFor.toISOString() } });
  } catch (e) {
    if (e instanceof SocialError) back(id, e.message);
    throw e;
  }
  redirect(`/content/${id}?auto=${when}`);
}

async function cancelAuto(formData: FormData) {
  "use server";
  const user = await requirePermission("content.publish");
  const id = String(formData.get("id"));
  await mustSee(user, id);
  try {
    await cancelAutoPosting(db, { organizationId: user.organizationId, itemId: id, userId: user.id });
    await audit(user, { action: "content.auto_cancel", entity: "ContentItem", entityId: id });
  } catch (e) {
    if (e instanceof SocialError || e instanceof ContentError) back(id, e.message);
    throw e;
  }
  redirect(`/content/${id}`);
}

async function retryAuto(formData: FormData) {
  "use server";
  const user = await requirePermission("content.publish");
  const id = String(formData.get("id"));
  await mustSee(user, id);
  try {
    if (!(await db.contentPublication.findFirst({ where: { id: String(formData.get("pub")), itemId: id, organizationId: user.organizationId }, select: { id: true } }))) notFound();
    const pub = await retryPublication(db, { organizationId: user.organizationId, publicationId: String(formData.get("pub")), userId: user.id });
    await audit(user, { action: "content.auto_retry", entity: "ContentPublication", entityId: pub.id });
  } catch (e) {
    if (e instanceof SocialError || e instanceof ContentError) back(id, e.message);
    throw e;
  }
  redirect(`/content/${id}?auto=now`);
}

const PUB_STATUS: Record<string, { label: string; cls: string }> = {
  QUEUED: { label: "Waiting", cls: "border-border text-muted" },
  PUBLISHING: { label: "Posting now", cls: "border-primary/30 text-primary" },
  PUBLISHED: { label: "Live", cls: "border-success/30 text-success" },
  FAILED: { label: "Failed", cls: "border-brand/30 text-brand" },
  CANCELLED: { label: "Cancelled", cls: "border-border text-muted" },
};

async function save(formData: FormData) {
  "use server";
  const user = await requirePermission("content.manage");
  const id = String(formData.get("id"));
  await mustSee(user, id);
  try {
    const platformCopy = Object.fromEntries([...formData.entries()].filter(([k]) => k.startsWith("pc_")).map(([k, v]) => [k.slice(3), String(v)]));
    await editContent(db, { organizationId: user.organizationId, id, copy: String(formData.get("copy") ?? ""), hashtags: String(formData.get("hashtags") ?? ""), platformCopy, firstComment: String(formData.get("firstComment") ?? ""), title: String(formData.get("title") ?? ""), plannedDate: String(formData.get("plannedDate") ?? ""), plannedTime: String(formData.get("plannedTime") ?? ""), postType: String(formData.get("postType") ?? "") || undefined, platforms: formData.getAll("platforms").map(String) });
    await audit(user, { action: "content.edit", entity: "ContentItem", entityId: id });
  } catch (e) {
    if (e instanceof ContentError) back(id, e.message);
    throw e;
  }
  redirect(`/content/${id}`);
}

async function makeImage(formData: FormData) {
  "use server";
  const user = await requirePermission("content.manage");
  const id = String(formData.get("id"));
  await mustSee(user, id);
  try {
    const f = await generateImage(db, defaultStorage(), { organizationId: user.organizationId, itemId: id, actor: toFileActor(user), note: String(formData.get("note") ?? "") });
    await audit(user, { action: "content.ai_image", entity: "ContentItem", entityId: id, after: { file: f.filename } });
  } catch (e) {
    if (e instanceof ContentAiError) back(id, e.message);
    throw e;
  }
  redirect(`/content/${id}?fileOk=${encodeURIComponent("AI image added to the creative files below. Check it before using it.")}`);
}

// The three redo buttons: each rewrites part of the post with Claude and saves it as a new version
async function redo(user: SessionUser, formData: FormData, mode: "CAPTION" | "IDEA" | "PLATFORMS") {
  const id = String(formData.get("id"));
  await mustSee(user, id);
  try {
    await redoPost(db, { organizationId: user.organizationId, itemId: id, mode, note: String(formData.get("note") ?? ""), actorId: user.id });
    await audit(user, { action: `content.ai_redo_${mode.toLowerCase()}`, entity: "ContentItem", entityId: id });
  } catch (e) {
    if (e instanceof ContentAiError) back(id, e.message);
    throw e;
  }
  redirect(`/content/${id}?redone=${mode}`);
}
async function redoCaption(formData: FormData) { "use server"; await redo(await requirePermission("content.manage"), formData, "CAPTION"); }
async function redoIdea(formData: FormData) { "use server"; await redo(await requirePermission("content.manage"), formData, "IDEA"); }
async function redoPlatforms(formData: FormData) { "use server"; await redo(await requirePermission("content.manage"), formData, "PLATFORMS"); }

async function addHashtags(formData: FormData) {
  "use server";
  const user = await requirePermission("content.manage");
  const id = String(formData.get("id"));
  await mustSee(user, id);
  try {
    const item = await db.contentItem.findFirst({ where: { id, organizationId: user.organizationId } });
    if (!item) back(id, "Post not found.");
    const groups = await db.hashtagGroup.findMany({ where: { organizationId: user.organizationId, clientId: item!.clientId, id: { in: formData.getAll("groupId").map(String) } } });
    if (groups.length === 0) back(id, "Tick at least one hashtag group.");
    await editContent(db, { organizationId: user.organizationId, id, copy: item!.copy, hashtags: mergeTags(item!.hashtags, groups.map((g) => g.tags).join(" ")) });
    await audit(user, { action: "content.hashtags_add", entity: "ContentItem", entityId: id, after: { groups: groups.map((g) => g.name) } });
  } catch (e) {
    if (e instanceof ContentError) back(id, e.message);
    throw e;
  }
  redirect(`/content/${id}`);
}

const REDONE: Record<string, string> = { CAPTION: "New caption written. The earlier one is kept under Earlier versions.", IDEA: "A different idea was written for this slot. The earlier one is kept under Earlier versions.", PLATFORMS: "A caption was written for each platform. Check each tab before sending it on." };

export default async function ContentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; fileError?: string; fileOk?: string; created?: string; redone?: string; auto?: string; design?: string; designError?: string; photo?: string; style?: string }> }) {
  const user = await requirePermission("content.view");
  const { id } = await params;
  const { error, fileError, fileOk, created, redone, auto, design, designError, photo, style } = await searchParams;
  const item = await db.contentItem.findFirst({ where: { id, organizationId: user.organizationId }, include: { events: { orderBy: { createdAt: "desc" } }, versions: { orderBy: { version: "desc" } }, publications: { include: { account: { select: { name: true, username: true } } }, orderBy: { platform: "asc" } } } });
  if (!item || !(await canSeeContentItem(db, user, item))) notFound();
  const [client, people, clientUsers, fileCount] = await Promise.all([
    item.clientId ? db.client.findUnique({ where: { id: item.clientId } }) : Promise.resolve(null),
    db.user.findMany({ where: { organizationId: user.organizationId }, select: { id: true, name: true } }),
    item.clientId ? db.user.findMany({ where: { clientId: item.clientId }, select: { id: true, name: true } }) : Promise.resolve([]),
    db.storedFile.count({ where: { organizationId: user.organizationId, ownerType: "CONTENT", ownerId: item.id, deletedAt: null } }),
  ]);
  const who = (e: { actorId: string; actorType: string }) => [...people, ...clientUsers].find((p) => p.id === e.actorId)?.name ?? "Unknown";
  const canManage = user.permissions.has("content.manage");
  const editable = canManage && isEditable(item.status);
  const [imagesOn, claudeOn, groups] = editable ? await Promise.all([isConfigured(db, user.organizationId, "GEMINI"), isConfigured(db, user.organizationId, "ANTHROPIC"), groupsFor(db, user.organizationId, item.clientId)]) : [false, false, []];
  const plats = item.platforms.length ? item.platforms : [item.platform];
  const pc = cleanPlatformCopy(item.platformCopy);
  const issues = captionIssues({ ...item, platforms: plats });
  const canPublish = user.permissions.has("content.publish");
  const autoPlats = autoPlatforms(item);
  const socialAccounts = canPublish && item.status === "APPROVED" && autoPlats.length
    ? await db.socialAccount.findMany({ where: { organizationId: user.organizationId, clientId: item.clientId ?? null, status: "ACTIVE", platform: { in: autoPlats } }, orderBy: { name: "asc" } }) : [];
  const pubs = item.publications.filter((x) => x.status !== "CANCELLED" || item.status === "SCHEDULED");
  const canCancelAuto = canPublish && item.publications.some((x) => x.status === "QUEUED" || x.status === "FAILED");
  const next = ["DRAFT", "INTERNAL_REVIEW", "CLIENT_REVIEW", "CHANGES_REQUESTED", "APPROVED", "SCHEDULED", "PUBLISHED"].filter((to) => canTransition("STAFF", item.status, to, Boolean(item.clientId)))
    .filter((to) => (to === "SCHEDULED" || to === "PUBLISHED" ? canPublish : canManage));
  return (
    <div className="space-y-6 max-w-3xl">
      <Link href="/content" className="text-sm text-muted hover:underline">← Content calendar</Link>
      <h1 className="text-2xl font-semibold tracking-tight">{item.title} <span className="text-base font-normal text-muted">{LABEL(item.status)} · version {item.version}</span></h1>
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${(STATUS_STYLE[item.status] ?? STATUS_STYLE.DRAFT).chip}`}>{(STATUS_STYLE[item.status] ?? STATUS_STYLE.DRAFT).label}</span>
        <span>{client?.name ?? "Our own account"}</span><span>·</span><span>{POST_TYPE_LABEL[item.postType] ?? item.postType}</span><span>·</span>
        <span className="inline-flex items-center gap-1">{(item.platforms.length ? item.platforms : [item.platform]).map((p) => <PlatformDot key={p} code={PLATFORM_META[p]?.code ?? "?"} color={PLATFORM_META[p]?.color ?? "#6b7280"} size={20} />)}</span>
        {item.plannedDate && <span>· {item.plannedDate}{item.plannedTime ? ` at ${item.plannedTime}` : ""}</span>}
      </div>
      {item.aiRunId && item.status === "DRAFT" && <p className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm">This draft was written by AI. Read it, correct anything the client would not say, and add the real creative before sending it for review.</p>}
      {created && <p className="rounded-lg bg-success/10 px-3 py-2 text-sm text-success">Post saved as a draft. Attach the creative below, then send it for review.</p>}
      {error && <Notice kind="error">{error}</Notice>}
      {redone && REDONE[redone] && <Notice kind="ok">{REDONE[redone]}</Notice>}
      {issues.length > 0 && <Notice kind="error">Fix before sending it on: {issues.map((i) => i.message).join(" ")}</Notice>}

      {/* What was provided and what to do with it, before any editing tools */}
      <section className="card space-y-5" aria-label={fileCount > 0 ? "Ready to post" : "Creative not attached yet"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{fileCount > 0 ? "Ready to post" : "Creative not attached yet"}</h2>
          <span className="text-xs text-muted">{fileCount} file{fileCount === 1 ? "" : "s"} attached</span>
        </div>
        {fileCount === 0 && <p className="text-sm text-muted">Add the image, carousel slides or video below{editable ? ", or make one under \u201cMake or change the design\u201d" : ""}. Then write or check the caption and send the post for review.</p>}
        <FilesPanel user={user} ownerType="CONTENT" ownerId={item.id} returnTo={`/content/${item.id}`} title="Creative" layout="gallery" zipName={item.title} bare flash={{ fileError, fileOk }} />

        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_16rem]">
          <div className="space-y-3">
            <div className="rounded-xl border border-border p-3">
              <div className="mb-2 flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">Caption</h3><CopyButton text={item.copy} label="Copy caption" targetId="cap-main" /></div>
              {item.copy ? <p id="cap-main" className="whitespace-pre-line text-sm">{item.copy}</p> : <p className="text-sm text-muted">No caption yet.</p>}
            </div>
            {Object.entries(pc).map(([p, t]) => (
              <div key={p} className="rounded-xl border border-border p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold"><PlatformDot code={PLATFORM_META[p]?.code ?? "?"} color={PLATFORM_META[p]?.color ?? "#6b7280"} size={16} />{PLATFORM_META[p]?.label ?? p} caption</h3>
                  <CopyButton text={t} label="Copy" targetId={`cap-${p}`} />
                </div>
                <p id={`cap-${p}`} className="whitespace-pre-line text-sm">{t}</p>
              </div>
            ))}
            {item.hashtags && (
              <div className="rounded-xl border border-border p-3">
                <div className="mb-1 flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">Hashtags</h3><CopyButton text={item.hashtags} label="Copy hashtags" targetId="cap-tags" /></div>
                <p id="cap-tags" className="text-sm text-muted">{item.hashtags}</p>
              </div>
            )}
            {item.firstComment && (
              <div className="rounded-xl border border-border p-3">
                <div className="mb-1 flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">First comment</h3><CopyButton text={item.firstComment} label="Copy" targetId="cap-first" /></div>
                <p id="cap-first" className="whitespace-pre-line text-sm">{item.firstComment}</p>
              </div>
            )}
          </div>

          <div className="space-y-3 text-sm">
            <div className="rounded-xl border border-border p-3">
              <h3 className="mb-2 text-sm font-semibold">When and where</h3>
              <p className="font-medium">{whenText(item.plannedDate, item.plannedTime)}</p>
              <p className="text-muted">{POST_TYPE_LABEL[item.postType] ?? item.postType} for {client?.name ?? "our own account"}</p>
              <ul className="mt-2 space-y-1">{plats.map((p) => <li key={p} className="flex items-center gap-2"><PlatformDot code={PLATFORM_META[p]?.code ?? "?"} color={PLATFORM_META[p]?.color ?? "#6b7280"} size={18} />{PLATFORM_META[p]?.label ?? p}</li>)}</ul>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm">
          <h3 className="mb-2 font-semibold">What to do</h3>
          {item.brief && <p className="mb-2 whitespace-pre-line">{item.brief}</p>}
          {item.sampleUrl && <p className="mb-2"><a className="underline" href={item.sampleUrl} target="_blank" rel="noopener noreferrer">Open the sample</a></p>}
          <ol className="list-decimal space-y-1 pl-5">
            <li>{fileCount > 0 ? "Download the creative (one file, or all of them as a .zip)." : "Attach the creative above."}</li>
            <li>Copy the caption{item.hashtags ? " and hashtags" : ""}.</li>
            <li>Schedule or post it on {plats.map((p) => PLATFORM_META[p]?.label ?? p).join(" and ")} for {whenText(item.plannedDate, item.plannedTime)}.</li>
            <li>Come back here and move the item on below{canPublish && next.includes("PUBLISHED") ? " (press \u201cConfirm it was published\u201d once it is live)" : ""}.</li>
          </ol>
          {item.taskId && <p className="mt-2 text-xs text-muted">A project task was created for the assignee.</p>}
        </div>
      </section>

      {next.length > 0 && (
        <section className="card space-y-2">
          <h2 className="font-semibold">Move this item</h2>
          <div className="flex flex-wrap gap-2">
            {next.map((to) => (
              <form key={to} action={move} className="flex gap-1 items-end">
                <input type="hidden" name="id" value={item.id} /><input type="hidden" name="to" value={to} />
                {needsComment(item.status, to) && <input name="comment" required placeholder="Reason" aria-label={`Reason for ${LABEL(to)}`} className="input !w-44" />}
                <button className={to === "PUBLISHED" ? "btn" : "btn-ghost"}>{to === "PUBLISHED" ? "Confirm it was published" : `To ${LABEL(to)}`}</button>
              </form>
            ))}
          </div>
          <p className="text-xs text-muted">Internal review must be completed by someone other than the author. Only the client can approve or request changes while it is in client review.</p>
        </section>
      )}

      {editable && (
        <details className={FOLD} open={fileCount === 0 || issues.length > 0}>
          <summary className={FOLD_SUMMARY}><FoldTitle title="Edit post details" hint="Title, caption, hashtags, platforms, post type, date and time" /></summary>
          <div className="border-t border-border p-1">
        <form action={save} className="grid gap-3 p-3">
          <input type="hidden" name="id" value={item.id} />
          <div><label className="label" htmlFor="title">Title</label><input id="title" name="title" defaultValue={item.title} className="input" /></div>
          <div><label className="label" htmlFor="brief-ro">Brief for the maker</label><p id="brief-ro" className="whitespace-pre-line text-sm text-muted">{item.brief || "No brief."}</p></div>
          <CaptionEditor platforms={plats} copy={item.copy} hashtags={item.hashtags ?? ""} firstComment={item.firstComment ?? ""} platformCopy={pc} />
          <fieldset><legend className="label">Platforms</legend><div className="flex flex-wrap gap-2">{PLATFORMS.filter((p) => p !== "OTHER" || item.platforms.includes("OTHER")).map((p) => <label key={p} className="flex cursor-pointer items-center gap-2 rounded-full border border-border bg-surface py-1 pl-1 pr-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10"><input type="checkbox" name="platforms" value={p} defaultChecked={(item.platforms.length ? item.platforms : [item.platform]).includes(p)} className="sr-only" /><PlatformDot code={PLATFORM_META[p].code} color={PLATFORM_META[p].color} />{PLATFORM_META[p].label}</label>)}</div></fieldset>
          <div className="grid grid-cols-3 gap-2">
            <div><label className="label" htmlFor="postType">Post type</label><select id="postType" name="postType" defaultValue={item.postType} className="input">{POST_TYPES.map((t) => <option key={t} value={t}>{POST_TYPE_LABEL[t]}</option>)}</select></div>
            <div><label className="label" htmlFor="plannedTime">Posting time</label><input id="plannedTime" name="plannedTime" type="time" defaultValue={item.plannedTime ?? ""} className="input" /></div>
          </div>
          <div className="max-w-56"><label className="label" htmlFor="plannedDate">Planned date</label><input id="plannedDate" name="plannedDate" type="date" defaultValue={item.plannedDate ?? ""} className="input" /></div>
          <div><button className="btn-ghost">Save</button></div>
        </form>
          </div>
        </details>
      )}
      {editable && (
        <details className={FOLD} open={fileCount === 0 || Boolean(design || designError || photo || style || redone)}>
          <summary className={FOLD_SUMMARY}><FoldTitle title="Make or change the design / caption with AI" hint="Redo with AI, saved hashtags, Design" /></summary>
          <div className="space-y-4 border-t border-border p-3">
      {editable && (claudeOn || imagesOn) && (
        <form className="card space-y-3" aria-label="Redo with AI">
          <input type="hidden" name="id" value={item.id} />
          <h2 className="font-semibold">Redo with AI</h2>
          <div><label className="label" htmlFor="redo-note">What should change? <span className="font-normal text-muted">(optional)</span></label>
            <input id="redo-note" name="note" maxLength={500} placeholder="e.g. shorter and funnier, mention free delivery, use Roman Urdu, brighter colours" className="input" /></div>
          <div className="flex flex-wrap gap-2">
            {claudeOn && <SubmitButton formAction={redoCaption} className="btn-ghost" pendingText="Writing…">New caption</SubmitButton>}
            {claudeOn && <SubmitButton formAction={redoIdea} className="btn-ghost" pendingText="Thinking of a new idea…">A different idea</SubmitButton>}
            {claudeOn && plats.length > 1 && <SubmitButton formAction={redoPlatforms} className="btn-ghost" pendingText="Writing for each platform…">Caption for each platform</SubmitButton>}
            {imagesOn && <SubmitButton formAction={makeImage} className="btn-ghost" pendingText="Making the image…">New image</SubmitButton>}
          </div>
          <p className="text-xs text-muted">Each redo saves a new version, so nothing is lost. Images (about 5 cents each) have no text or logo and are added to the files below. Unsaved edits above are lost, so save first.</p>
        </form>
      )}
      {editable && groups.length > 0 && (
        <form action={addHashtags} className="card space-y-2" aria-label="Hashtag groups">
          <input type="hidden" name="id" value={item.id} />
          <h2 className="font-semibold">Add saved hashtags</h2>
          <div className="flex flex-wrap gap-2">{groups.map((g) => <label key={g.id} title={g.tags} className="flex cursor-pointer items-center gap-2 rounded-full border border-border px-3 py-1 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10"><input type="checkbox" name="groupId" value={g.id} className="sr-only" />{g.name}</label>)}</div>
          <SubmitButton className="btn-ghost" pendingText="Adding…">Add to hashtags</SubmitButton>
        </form>
      )}
      {editable && <DesignPanel user={user} item={item} claudeOn={claudeOn} imagesOn={imagesOn} flash={{ design, designError, photo, style }} />}
          </div>
        </details>
      )}

      {auto === "scheduled" && <Notice kind="ok">Scheduled. It goes out by itself at the planned time. You and the team are told when it is live or if anything fails.</Notice>}
      {auto === "now" && <Notice kind="ok">Posting now. Refresh in a minute to see the link (videos on Instagram can take a few minutes).</Notice>}
      {canPublish && item.status === "APPROVED" && autoPlats.length > 0 && (
        <form action={scheduleAuto} className="card space-y-3" aria-label="Post automatically">
          <input type="hidden" name="id" value={item.id} />
          <h2 className="font-semibold">Post automatically</h2>
          <p className="text-sm text-muted">Goes out {item.plannedDate ? <>on {item.plannedDate} at {item.plannedTime ?? "10:00"} (company time), or straight away if that time has passed</> : "once the post has a date"}. Uses the attached image(s) or video and the caption for each platform.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {autoPlats.map((p) => {
              const list = socialAccounts.filter((a) => a.platform === p);
              return (
                <div key={p}>
                  <label className="label flex items-center gap-1.5" htmlFor={`acct-${p}`}><PlatformDot code={PLATFORM_META[p]?.code ?? "?"} color={PLATFORM_META[p]?.color ?? "#6b7280"} size={16} />{PLATFORM_META[p]?.label}</label>
                  {list.length ? (
                    <select id={`acct-${p}`} name={`acct_${p}`} defaultValue={list[0].id} className="input">
                      {list.map((a) => <option key={a.id} value={a.id}>{a.name}{a.username ? ` (@${a.username})` : ""}</option>)}
                      <option value="">Post by hand</option>
                    </select>
                  ) : <p className="text-sm text-muted">No {PLATFORM_META[p]?.label} account connected for {client?.name ?? "our own posts"}. <Link className="underline" href="/content/accounts">Connect one</Link></p>}
                </div>
              );
            })}
          </div>
          {socialAccounts.length > 0 && <SubmitButton className="btn" pendingText="Scheduling…">Schedule posting</SubmitButton>}
          {plats.some((p) => !autoPlats.includes(p)) && <p className="text-xs text-muted">{plats.filter((p) => !autoPlats.includes(p)).map((p) => PLATFORM_META[p]?.label ?? p).join(", ")}: posted by hand for now. Press &ldquo;Confirm it was published&rdquo; after.</p>}
        </form>
      )}
      {pubs.length > 0 && (
        <section className="card space-y-2" aria-label="Automatic posting">
          <h2 className="font-semibold">Automatic posting</h2>
          <ul className="divide-y divide-border text-sm">
            {pubs.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-2 py-2">
                <PlatformDot code={PLATFORM_META[x.platform]?.code ?? "?"} color={PLATFORM_META[x.platform]?.color ?? "#6b7280"} size={18} />
                <span className="font-medium">{x.account.name}</span>
                <span className={`rounded-full border px-2 py-0.5 text-xs ${(PUB_STATUS[x.status] ?? PUB_STATUS.QUEUED).cls}`}>{(PUB_STATUS[x.status] ?? PUB_STATUS.QUEUED).label}</span>
                <span className="text-xs text-muted">{x.status === "PUBLISHED" && x.publishedAt ? `posted ${x.publishedAt.toLocaleString("en-GB")}` : x.status === "QUEUED" ? `at ${x.scheduledFor.toLocaleString("en-GB")}` : ""}</span>
                {x.permalink && <a href={x.permalink} target="_blank" rel="noopener noreferrer" className="underline">Open post</a>}
                {canPublish && (x.status === "FAILED" || x.status === "CANCELLED") && item.status !== "PUBLISHED" && <form action={retryAuto} className="ml-auto"><input type="hidden" name="id" value={item.id} /><input type="hidden" name="pub" value={x.id} /><SubmitButton className="btn-ghost" pendingText="Queuing…">Try again</SubmitButton></form>}
                {x.error && <p className={`w-full text-xs ${x.status === "PUBLISHED" ? "text-muted" : "text-brand"}`}>{x.error}</p>}
              </li>
            ))}
          </ul>
          {canCancelAuto && item.status === "SCHEDULED" && (
            <form action={cancelAuto}><input type="hidden" name="id" value={item.id} />
              <ConfirmButton title="Stop automatic posting?" message="Posts that have not gone out yet are stopped. If nothing went out, the post goes back to Approved." confirmLabel="Stop posting">Stop automatic posting</ConfirmButton></form>
          )}
        </section>
      )}

      <section className="card">
        <h2 className="font-semibold mb-2">History</h2>
        <ul className="text-sm space-y-1">
          {item.events.map((e) => (
            <li key={e.id} className="border-t border-border pt-1 first:border-0 first:pt-0">
              <span className="text-xs text-muted">{e.createdAt.toLocaleString()}</span> · <strong>{who(e)}</strong>{e.actorType === "CLIENT" && " (client)"}: {e.fromStatus ? `${LABEL(e.fromStatus)} to ` : "created as "}{LABEL(e.toStatus)}{e.comment && <span className="text-muted"> · &ldquo;{e.comment}&rdquo;</span>}
            </li>
          ))}
        </ul>
      </section>
      {item.versions.length > 1 && (
        <section className="card">
          <h2 className="font-semibold mb-2">Earlier versions</h2>
          {item.versions.slice(1).map((v) => <p key={v.id} className="text-sm border-t border-border py-1"><span className="text-xs text-muted">v{v.version}</span> {v.copy}</p>)}
        </section>
      )}
    </div>
  );
}
