import { NextResponse } from "next/server";
import { audit, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { messageFor, receivingConfig } from "@/lib/mailboxes";
import { RemoteError, pickAttachment, receivedEmailId, resendAttachments } from "@/lib/mail-remote";
import { serveBytes } from "@/lib/serve-bytes";
import { ScanUnavailableError, scannerFromEnv } from "@/lib/virus-scan";

export const dynamic = "force-dynamic";

const say = (status: number, text: string) => new NextResponse(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });

// Downloads one attachment of a received email, for members of its mailbox only. The file is fetched from Resend (which
// keeps received attachments), checked by the virus scanner when one is configured, and always sent as a download.
export async function GET(req: Request, { params }: { params: Promise<{ id: string; index: string }> }) {
  const user = await requireUser();
  const { id, index } = await params;
  const m = await messageFor(db, user, id);
  const i = Number(index);
  if (!m || m.direction !== "IN" || !Number.isInteger(i) || i < 0 || i >= m.attachmentNames.length) return say(404, "Attachment not found.");
  const emailId = receivedEmailId(m.providerId);
  const { apiKey } = receivingConfig();
  if (!emailId) return say(404, "This attachment was not kept by the mail service.");
  if (!apiKey) return say(503, "Email receiving is not configured, so attachments cannot be downloaded.");
  try {
    const source = resendAttachments(apiKey);
    const a = pickAttachment(await source.list(emailId), m.attachmentNames, i);
    if (!a) return say(404, "The mail service no longer has this file.");
    const bytes = await source.download(a);
    const scan = scannerFromEnv();
    if (scan) {
      const r = await scan(bytes);
      if (r.status === "INFECTED") {
        await audit(user, { action: "mail.attachment_blocked", entity: "MailMessage", entityId: m.id, after: { file: a.filename, signature: r.signature } });
        return say(422, `This file was blocked: the virus scanner found ${r.signature}.`);
      }
    }
    await audit(user, { action: "mail.attachment_download", entity: "MailMessage", entityId: m.id, after: { file: a.filename, bytes: bytes.length } });
    return serveBytes(req, bytes, { contentType: a.contentType.replace(/[^a-z0-9.+\/-]/g, "") || "application/octet-stream", filename: a.filename, inline: false });
  } catch (e) {
    if (e instanceof RemoteError) return say(502, e.message);
    if (e instanceof ScanUnavailableError) return say(503, `${e.message} The file was not downloaded.`);
    throw e;
  }
}
