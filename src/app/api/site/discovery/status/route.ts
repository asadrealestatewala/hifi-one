import { createHash, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { limiter } from "@/lib/rate-limit";
import { RELATED } from "@/lib/discovery";

export const dynamic = "force-dynamic";

// Read-only delivery check for discovery call invites (Asad, 2026-12-12: "check it through the code"). GET with
// "Authorization: Bearer <key>"; only the SHA-256 of the key is in the code, so the repository does not reveal it. Without the
// right key it answers 404 and wrong keys are rate limited. It returns counts and each invite's status with the lead's FIRST
// name only: no emails, phone numbers, companies or tokens.
const KEY_SHA256 = "98bfd33b01feb1188574ed028f83f2d02555c3f5888c7e4379f873cb036e5917";
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", "x-robots-tag": "noindex" } });

export async function GET(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  if (!limiter("discovery-status", 20, 3_600_000).take(ip)) return reply({ error: "Too many requests" }, 429);
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const a = createHash("sha256").update(given).digest();
  if (!given || !timingSafeEqual(a, Buffer.from(KEY_SHA256, "hex"))) return reply({ error: "Not found" }, 404);
  const [settings, invites, emails] = await Promise.all([
    db.discoverySettings.findMany({ select: { organizationId: true, enabled: true, mailboxId: true, hostUserId: true, bookedStageId: true, backfillFrom: true, dailyCap: true } }),
    db.discoveryInvite.findMany({ orderBy: { createdAt: "asc" }, select: { status: true, backfill: true, stopReason: true, sentAt: true, firstOpenedAt: true, openCount: true, firstClickedAt: true, clickCount: true, nudgesSent: true, failures: true, createdAt: true, leadId: true } }),
    db.emailMessage.findMany({ where: { relatedType: RELATED }, orderBy: { createdAt: "desc" }, take: 50, select: { status: true, error: true, createdAt: true, sentAt: true } }),
  ]);
  const names = new Map((await db.lead.findMany({ where: { id: { in: invites.map((i) => i.leadId) } }, select: { id: true, name: true } })).map((l) => [l.id, l.name]));
  return reply({
    now: new Date().toISOString(),
    settings: settings.map((s) => ({ enabled: s.enabled, mailboxSet: !!s.mailboxId, hostSet: !!s.hostUserId, stageSet: !!s.bookedStageId, backfillFrom: s.backfillFrom, dailyCap: s.dailyCap })),
    invites: invites.map(({ leadId, ...i }) => ({ firstName: (names.get(leadId) ?? "").trim().split(/\s+/)[0] ?? "", ...i })),
    emails,
  });
}
