import { appWebCode } from "@/lib/auth";
import { computerOnly, safeNextPath } from "@/lib/app-web";
import { isResponse, json, readJson, requireMobileAccount, str } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

// The app asks for a website page: answers a one-minute, one-use link that signs the in-app browser in to this same session
// and opens the page. Pages that never open on a phone are refused here too (the app shows "Open on a computer").
export async function POST(req: Request) {
  const a = await requireMobileAccount(req);
  if (isResponse(a)) return a;
  const body = await readJson(req);
  const path = safeNextPath(str(body.path, 500), "");
  if (!path) return json({ error: "That page is not on Hifi One." }, 400);
  const why = computerOnly(path);
  if (why) return json({ error: `${why} opens on a computer only.`, code: "computer_only" }, 403);
  const code = await appWebCode(a.token);
  if (!code) return json({ error: "Your session has ended. Sign in again." }, 401);
  return json({ url: `/api/app/web-login?code=${encodeURIComponent(code)}&next=${encodeURIComponent(path)}` });
}
