import { signingKey } from "@/lib/app-updates";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Public by design: the certificate (never the private key) that app builds embed to check that updates came from this server.
export async function GET(): Promise<Response> {
  const { certificatePem } = signingKey();
  return new Response(certificatePem, { headers: { "content-type": "application/x-pem-file", "cache-control": "no-store" } });
}
