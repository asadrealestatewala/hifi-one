import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { messageFor } from "@/lib/mailboxes";
import { RemoteError, fetchRemoteImage, imageSecret, imageSignatureOk } from "@/lib/mail-remote";

export const dynamic = "force-dynamic";

const miss = () => new NextResponse(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });

// A picture from the sender's servers, loaded through Hifi One after the reader chose "Show pictures": the sender sees this
// server, not the reader. Only addresses that appear in the email (signed when the page was made) and only public
// internet addresses are fetched; members of the mailbox only.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const q = new URL(req.url).searchParams;
  const url = q.get("u") ?? "";
  const sig = q.get("s") ?? "";
  if (!url || !sig || !imageSignatureOk(imageSecret(), id, url, sig)) return miss();
  if (!(await messageFor(db, user, id))) return miss();
  try {
    const { bytes, contentType } = await fetchRemoteImage(url);
    return new NextResponse(new Uint8Array(bytes), {
      headers: { "Content-Type": contentType, "Content-Length": String(bytes.length), "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox; default-src 'none'" },
    });
  } catch (e) {
    if (e instanceof RemoteError) return miss();
    throw e;
  }
}
