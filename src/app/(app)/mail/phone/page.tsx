import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { mailAppSettings } from "@/lib/mailcow";
import { Empty, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { mailAppPasswordAction } from "../actions";

export const dynamic = "force-dynamic";

// Use your own company mailbox in a phone or desktop mail app. Only the owner sees this and only the owner sets the password.
export default async function MailOnPhone({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const boxes = await db.mailbox.findMany({ where: { organizationId: user.organizationId, kind: "PERSONAL", ownerId: user.id, active: true, serverStatus: "ACTIVE" }, orderBy: { address: "asc" } });
  const app = mailAppSettings();
  return (
    <div className="space-y-5 max-w-3xl">
      <PageHeader back={{ href: "/mail", label: "Mailbox" }} title="Use on your phone" subtitle="Read and send your company email in the Gmail app, iPhone Mail or Outlook as well as here. Both show the same mailbox." />
      {sp.ok && <Notice kind="ok">{sp.ok}</Notice>}
      {sp.error && <Notice kind="error">{sp.error}</Notice>}
      {boxes.length === 0 ? (
        <Empty title="No mailbox on the company mail server">Your mailbox works inside Hifi One. Ask an administrator to put it on the company mail server for phone access.</Empty>
      ) : boxes.map((mb) => (
        <section key={mb.id} className="card space-y-4 text-sm">
          <h2 className="font-semibold">{mb.address}</h2>
          <form action={mailAppPasswordAction} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <input type="hidden" name="mailboxId" value={mb.id} />
            <div><label className="label" htmlFor={`pw-${mb.id}`}>New mail password</label><input id={`pw-${mb.id}`} name="password" type="password" className="input" required minLength={12} maxLength={128} autoComplete="new-password" /></div>
            <div><label className="label" htmlFor={`pw2-${mb.id}`}>Type it again</label><input id={`pw2-${mb.id}`} name="confirm" type="password" className="input" required minLength={12} maxLength={128} autoComplete="new-password" /></div>
            <SubmitButton pendingText="Saving…">Set password</SubmitButton>
          </form>
          <p className="text-muted">At least 12 characters with letters and a number. This password is only for mail apps; your Hifi One sign-in does not change. Hifi One does not keep it, so if you forget it, set a new one here.</p>
          <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-[max-content_1fr]">
            <dt className="text-muted">Email address and user name</dt><dd className="font-medium">{mb.address}</dd>
            <dt className="text-muted">Incoming (IMAP)</dt><dd>{app.host}, port {app.imapPort}, SSL/TLS</dd>
            <dt className="text-muted">Outgoing (SMTP)</dt><dd>{app.host}, port {app.smtpPort} SSL/TLS (or {app.smtpStartTlsPort} STARTTLS), sign-in required</dd>
            <dt className="text-muted">Webmail</dt><dd><a className="underline" href={app.webmail} target="_blank" rel="noreferrer">{app.webmail}</a></dd>
          </dl>
          <details><summary className="cursor-pointer">Step by step</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li><strong>Gmail app (Android or iPhone):</strong> Settings → Add account → Other → enter {mb.address} → Personal (IMAP) → your mail password; use the server details above if asked.</li>
              <li><strong>iPhone Mail:</strong> Settings → Apps → Mail → Mail Accounts → Add Account → Other → Add Mail Account → choose IMAP and enter the details above for incoming and outgoing.</li>
              <li><strong>Outlook (Windows, Mac, phone):</strong> Add account → enter {mb.address} → Advanced / choose IMAP → enter the details above.</li>
            </ol>
          </details>
        </section>
      ))}
      <p className="text-sm text-muted"><Link className="underline" href="/mail">Back to Mailbox</Link></p>
    </div>
  );
}
