import { audit } from "@/lib/auth";
import { db } from "@/lib/db";
import { isResponse, json, readJson, requireMobileUser, staffCaller, str } from "@/lib/mobile-api";
import { officeMessage, partnerAct, partnersInbox } from "@/lib/mobile-office";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const a = await requireMobileUser(req, "partners.manage");
  if (isResponse(a)) return a;
  return json(await partnersInbox(db, staffCaller(a.user)));
}

// { op: "reject", id, reason } | { op: "inquiry", id, status, note? }
export async function POST(req: Request) {
  const a = await requireMobileUser(req, "partners.manage");
  if (isResponse(a)) return a;
  const b = await readJson(req);
  const u = staffCaller(a.user);
  try {
    const r = b.op === "reject" ? await partnerAct(db, u, { op: "reject", id: str(b.id, 60), reason: str(b.reason, 700) })
      : b.op === "inquiry" ? await partnerAct(db, u, { op: "inquiry", id: str(b.id, 60), status: str(b.status, 20), note: str(b.note, 2000) }) : null;
    if (!r) return json({ error: "Unknown action." }, 400);
    await audit(a.user, { ...r.audit, after: { ...r.audit.after, via: "mobile" } });
    return json({ message: r.message, ...(await partnersInbox(db, u)) });
  } catch (e) {
    const m = officeMessage(e);
    if (m) return json({ error: m }, m === "You do not have access to this." ? 403 : 409);
    throw e;
  }
}
