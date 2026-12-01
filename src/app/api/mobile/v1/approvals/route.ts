import { audit } from "@/lib/auth";
import { db } from "@/lib/db";
import { decideOnPhone, staffApprovals, staffMessage } from "@/lib/mobile-staff";
import { isResponse, json, readJson, requireMobileUser, staffCaller, str } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

// Everything waiting for the caller's decision. Which kinds appear depends on their permissions (approvals.ts),
// so this route needs a staff session only; deciding checks the kind's own permission in decideOnPhone.
export async function GET(req: Request) {
  const a = await requireMobileUser(req);
  if (isResponse(a)) return a;
  return json(await staffApprovals(db, staffCaller(a.user)));
}

// { kind: "leave" | "visits" | "requests" | "onboarding" | "corrections", id, decision: "approve" | "reject" | "review", note? }
export async function POST(req: Request) {
  const a = await requireMobileUser(req);
  if (isResponse(a)) return a;
  const b = await readJson(req);
  const decision = str(b.decision, 10);
  if (decision !== "approve" && decision !== "reject" && decision !== "review") return json({ error: "Choose approve or reject." }, 400);
  const u = staffCaller(a.user);
  try {
    const r = await decideOnPhone(db, u, { kind: str(b.kind, 20), id: str(b.id, 60), decision, note: str(b.note, 1000) });
    await audit(a.user, { ...r.audit, after: { ...r.audit.after, via: "mobile" } });
    return json({ message: r.message, ...(await staffApprovals(db, u)) });
  } catch (e) {
    const m = staffMessage(e);
    if (m) return json({ error: m }, m === "You do not have access to this." ? 403 : 409);
    throw e;
  }
}
