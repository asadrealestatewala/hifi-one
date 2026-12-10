import { llmsTxt } from "../(site)/_content/llms";

// Public summary for AI answer engines (see _content/llms.ts). Static: rebuilt with each deploy.
export const dynamic = "force-static";

export function GET() {
  return new Response(llmsTxt(false), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
