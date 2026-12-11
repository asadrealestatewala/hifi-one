import { db } from "@/lib/db";
import { recordOpen } from "@/lib/discovery";

export const dynamic = "force-dynamic";

// The invisible image in a discovery call invite: loading it records that the email was opened. Public by design (an email client
// fetches it); it always answers with the same image, whatever the token, so it tells a caller nothing.
const GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  await recordOpen(db, token.replace(/\.gif$/, "")).catch((e) => console.error("discovery open", e));
  return new Response(new Uint8Array(GIF), { headers: { "content-type": "image/gif", "cache-control": "no-store, no-cache, must-revalidate, private", "content-length": String(GIF.length) } });
}
