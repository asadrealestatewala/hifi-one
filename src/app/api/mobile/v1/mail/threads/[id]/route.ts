import { audit } from "@/lib/auth";
import { db } from "@/lib/db";
import { MailError } from "@/lib/mailer";
import { mailConversation, phoneMark } from "@/lib/mobile-mail";
import { isResponse, json, readJson, requireMobileUser, str } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

// One conversation (members of its mailbox only). Opening it marks it read.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireMobileUser(req);
  if (isResponse(a)) return a;
  const t = await mailConversation(db, a.user, (await params).id);
  return t ? json(t) : json({ error: "Conversation not found." }, 404);
}

// Archive, bring back or mark unread: { op: "archive" | "unarchive" | "unread" }
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireMobileUser(req);
  if (isResponse(a)) return a;
  const id = (await params).id;
  const op = str((await readJson(req)).op, 20);
  try {
    await phoneMark(db, a.user, id, op);
    await audit(a.user, { action: `mail.${op}`, entity: "MailThread", entityId: id, after: { via: "mobile" } });
    return json({ ok: true });
  } catch (e) {
    if (e instanceof MailError) return json({ error: e.message }, 400);
    throw e;
  }
}
