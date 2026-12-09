import { audit } from "@/lib/auth";
import { db } from "@/lib/db";
import { MailError } from "@/lib/mailer";
import { phoneSend } from "@/lib/mobile-mail";
import { isClientRef } from "@/lib/mobile-outbox";
import { isResponse, json, readJson, requireMobileUser, str } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

// A reply or new email from the phone's Outbox: { clientRef, mailboxId, to, cc?, subject, text, threadId? }.
// Sent from the mailbox's own address, members who may send only; a repeat of the same clientRef answers the first result.
export async function POST(req: Request) {
  const a = await requireMobileUser(req);
  if (isResponse(a)) return a;
  const b = await readJson(req);
  if (!isClientRef(b.clientRef)) return json({ error: "Update the app and try again." }, 400);
  try {
    const r = await phoneSend(db, a.user, {
      clientRef: b.clientRef, mailboxId: str(b.mailboxId, 50), to: str(b.to, 320), cc: str(b.cc, 2000) || undefined,
      subject: str(b.subject, 300), text: str(b.text, 50_000), threadId: str(b.threadId, 50) || null,
    });
    if (!r.repeat && r.id) await audit(a.user, { action: "mail.send", entity: "MailMessage", entityId: r.id, after: { status: r.status, via: "mobile" } });
    return json(r);
  } catch (e) {
    if (e instanceof MailError) return json({ error: e.message }, 422);
    throw e;
  }
}
