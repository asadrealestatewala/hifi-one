// One-off emails sent from a shared mailbox (for example a demo invitation to a lead from hello@), queued as QueuedEmail rows
// by an administrator or a data migration. The runner in instrumentation.ts calls runQueuedEmails every minute.
// Sends once: a row is claimed (QUEUED -> SENDING) before the provider is called, a row the provider accepted is never sent again,
// and a row is skipped when the mailbox already holds a sent message with the same subject to the same address.
// Rows that were not sent (no mail account, provider error) go back to QUEUED and are tried at most MAX_ATTEMPTS times.
import type { PrismaClient } from "@prisma/client";
import { sendEmail } from "./mailer";

type Db = PrismaClient;
export const MAX_ATTEMPTS = 3;
export const RELATED_TYPE = "QUEUED_EMAIL";

export type QueuedRunResult = { id: string; status: "SENT" | "FAILED" | "SKIPPED" | "RETRY"; error?: string };

export async function runQueuedEmails(db: Db, now: Date = new Date()): Promise<QueuedRunResult[]> {
  const due = await db.queuedEmail.findMany({ where: { status: "QUEUED", sendAfter: { lte: now } }, orderBy: { createdAt: "asc" }, take: 20 });
  const out: QueuedRunResult[] = [];
  for (const q of due) {
    // Claim first, so two servers or overlapping ticks never send the same row.
    const claimed = await db.queuedEmail.updateMany({ where: { id: q.id, status: "QUEUED" }, data: { status: "SENDING", attempts: { increment: 1 } } });
    if (claimed.count !== 1) continue;
    const addr = q.toAddress.trim();
    const already = await db.mailMessage.findFirst({
      where: { mailboxId: q.mailboxId, direction: "OUT", status: "SENT", subject: q.subject, toAddresses: { hasSome: [addr, addr.toLowerCase()] } },
      select: { id: true },
    });
    if (already) {
      await db.queuedEmail.update({ where: { id: q.id }, data: { status: "SKIPPED", error: "Already in the mailbox's Sent folder." } });
      out.push({ id: q.id, status: "SKIPPED" });
      continue;
    }
    let status = "FAILED";
    let error: string | null = null;
    try {
      const logged = await sendEmail(db, {
        organizationId: q.organizationId, mailboxId: q.mailboxId, to: q.toAddress, subject: q.subject, text: q.text,
        fromName: q.fromName ?? undefined, relatedType: RELATED_TYPE, relatedId: q.id, now,
      });
      status = logged.status;
      error = logged.error ?? null;
    } catch (e) {
      error = e instanceof Error ? e.message : "Unknown error";
    }
    if (status === "SENT") {
      await db.queuedEmail.update({ where: { id: q.id }, data: { status: "SENT", sentAt: new Date(), error: null } });
      out.push({ id: q.id, status: "SENT" });
    } else {
      const attempts = q.attempts + 1;
      const final = attempts >= MAX_ATTEMPTS;
      await db.queuedEmail.update({
        where: { id: q.id },
        data: { status: final ? "FAILED" : "QUEUED", error: (error ?? status).slice(0, 500), sendAfter: new Date(now.getTime() + 5 * 60_000) },
      });
      out.push({ id: q.id, status: final ? "FAILED" : "RETRY", error: error ?? status });
      if (!final) continue;
    }
    if (q.notifyAddress) {
      const sent = status === "SENT";
      await sendEmail(db, {
        organizationId: q.organizationId, mailboxId: q.mailboxId, to: q.notifyAddress,
        subject: `${sent ? "Sent" : "Not sent"}: ${q.subject}`.slice(0, 200),
        text: sent
          ? `This email went out from the mailbox to ${q.toAddress} at ${new Date().toISOString()} (UTC). A copy is in the mailbox's Sent folder.\n\n---\n\n${q.text}`
          : `This email could not be sent to ${q.toAddress} after ${MAX_ATTEMPTS} tries. Reason: ${error ?? status}`,
        relatedType: RELATED_TYPE, relatedId: `${q.id}:notice`, now,
      }).catch((e) => console.error("Queued email notice failed", e));
    }
  }
  return out;
}
