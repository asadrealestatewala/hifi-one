import { db } from "@/lib/db";
import { PHONE_FOLDERS, mailHome, type PhoneFolder } from "@/lib/mobile-mail";
import { isResponse, json, requireMobileUser } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

// The mailboxes this staff member belongs to and the newest conversations of one (?box=&folder=inbox|sent|archived).
export async function GET(req: Request) {
  const a = await requireMobileUser(req);
  if (isResponse(a)) return a;
  const u = new URL(req.url).searchParams;
  const f = u.get("folder") ?? "inbox";
  const folder: PhoneFolder = (PHONE_FOLDERS as readonly string[]).includes(f) ? (f as PhoneFolder) : "inbox";
  return json(await mailHome(db, a.user, u.get("box"), folder));
}
