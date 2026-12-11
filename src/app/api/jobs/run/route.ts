import crypto from "node:crypto";
import { db } from "@/lib/db";
import { runJobs, jobKeys } from "@/lib/jobs";
import { runFollowUps } from "@/lib/followups";
import { runDiscovery } from "@/lib/discovery";
import { drainWebsiteChecks } from "@/lib/website-checks";
import { limiter } from "@/lib/rate-limit";
import { runDuePublications } from "@/lib/social-meta";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

// For an external scheduler (cron, a hosting platform's scheduled task): POST with "Authorization: Bearer <JOBS_TOKEN>".
// Without JOBS_TOKEN set the endpoint is off. The token is compared in constant time and wrong guesses are rate limited.
export async function POST(req: Request) {
  const expected = process.env.JOBS_TOKEN;
  if (!expected || expected.length < 24) return reply({ error: "Not configured" }, 404);
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  if (!crypto.timingSafeEqual(a, b)) {
    if (!limiter("jobs-bad", 10, 600_000).take(ip)) return reply({ error: "Too many attempts" }, 429);
    return reply({ error: "Unauthorized" }, 401);
  }
  const params = new URL(req.url).searchParams;
  // ?only=followups sends due follow-up emails without touching the daily jobs (for a scheduler that calls every few minutes)
  if (params.get("only") === "followups") return reply({ ok: true, followUps: await runFollowUps(db) });
  // ?only=discovery sends due discovery call invites, nudges and reminders
  if (params.get("only") === "discovery") return reply({ ok: true, discovery: await runDiscovery(db) });
  // ?only=checks works through queued Prospector website checks
  if (params.get("only") === "checks") return reply({ ok: true, websiteChecks: await drainWebsiteChecks(db) });
  // ?only=publish sends Facebook and Instagram posts that are due (the server also does this every minute by itself)
  if (params.get("only") === "publish") return reply({ ok: true, publishing: await runDuePublications(db) });
  const only = params.get("only")?.split(",").filter((k) => jobKeys.includes(k));
  const results = await runJobs(db, { trigger: "SCHEDULE", only: only?.length ? only : undefined });
  const followUps = only?.length ? [] : await runFollowUps(db);
  return reply({ ok: true, results, followUps });
}
