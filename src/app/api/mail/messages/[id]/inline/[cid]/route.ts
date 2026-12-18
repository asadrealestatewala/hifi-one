import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { messageFor, receivingConfig } from "@/lib/mailboxes";
import { RemoteError, receivedEmailId, resendAttachments } from "@/lib/mail-remote";

export const dynamic = "force-dynamic";

const miss = () => new NextResponse(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
const PICTURE = /^image\/(png|jpeg|gif|webp|avif|bmp)$/;

// A picture sent inside a received email (a logo or signature, addressed as cid:...), for members of its mailbox only.
// Pictures only, never SVG or other files, so nothing active can load into the email frame this way.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; cid: string }> }) {
  const user = await requireUser();
  const { id, cid } = await params;
  const m = await messageFor(db, user, id);
  const emailId = m && m.direction === "IN" ? receivedEmailId(m.providerId) : null;
  const { apiKey } = receivingConfig();
  if (!emailId || !apiKey) return miss();
  try {
    const source = resendAttachments(apiKey);
    const a = (await source.list(emailId)).find((x) => x.contentId === decodeURIComponent(cid));
    if (!a || !PICTURE.test(a.contentType) || a.size > 5 * 1024 * 1024) return miss();
    const bytes = await source.download(a);
    return new NextResponse(new Uint8Array(bytes), {
      headers: { "Content-Type": a.contentType, "Content-Length": String(bytes.length), "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox; default-src 'none'" },
    });
  } catch (e) {
    if (e instanceof RemoteError) return miss();
    throw e;
  }
}
