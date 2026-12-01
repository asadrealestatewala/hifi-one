import { audit } from "@/lib/auth";
import { db } from "@/lib/db";
import { hrCirculars, sendFromPhone, staffMessage } from "@/lib/mobile-staff";
import { isResponse, json, readJson, requireMobileUser, staffCaller, str } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

// Recent circulars with how many have read each, plus the kinds and departments for a new one.
export async function GET(req: Request) {
  const a = await requireMobileUser(req, "circulars.send");
  if (isResponse(a)) return a;
  return json(await hrCirculars(db, staffCaller(a.user)));
}

// { kind, title, body, departmentIds? } sends a text circular to everyone, or to the chosen departments.
export async function POST(req: Request) {
  const a = await requireMobileUser(req, "circulars.send");
  if (isResponse(a)) return a;
  const b = await readJson(req);
  const u = staffCaller(a.user);
  try {
    const departmentIds = Array.isArray(b.departmentIds) ? b.departmentIds.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 60)) : [];
    const r = await sendFromPhone(db, u, { kind: str(b.kind, 30), title: str(b.title, 200), body: str(b.body, 5000), departmentIds });
    await audit(a.user, { ...r.audit, after: { ...r.audit.after, via: "mobile" } });
    return json({ message: r.message, ...(await hrCirculars(db, u)) });
  } catch (e) {
    const m = staffMessage(e);
    if (m) return json({ error: m }, 400);
    throw e;
  }
}
