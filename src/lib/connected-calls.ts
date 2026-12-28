// Connected calls: an office sales agent's daily target (DECISIONS.md 2026-12-28). The agent finds a business (on Google, say), calls it, and
// records only a call that was picked up, in one step ("Log a call" in Prospector):
//   - Not interested: the business is saved as a prospect and closed as not interested, with the call on record
//   - Interested: the business is saved and becomes a CRM lead at once, owned by the agent, with the call on record
// A call nobody answered is not recorded at all. The number goes through the full duplicate check of Add prospect (any prospect of any
// Solution, any lead, a client, the do-not-contact list; agents are always refused), so a number can never be counted twice.
// The day's count is the number of distinct prospects the person logged a picked-up phone call with (channel CALL, result "Spoke to
// them") in the company's day; Log contact on an assigned prospect counts the same way. Free of Next.js imports so it can be tested.
import type { PrismaClient } from "@prisma/client";
import { addProspect } from "./prospect-manual";
import { logOutreach } from "./prospect-crm";
import { ProspectorError, type Actor } from "./prospector";

type Db = PrismaClient;
export const CALL_OUTCOMES = ["INTERESTED", "NOT_INTERESTED"] as const;
export type CallOutcome = (typeof CALL_OUTCOMES)[number];
export type CallInput = { business?: string; contactName?: string; phone?: string; country?: string; outcome?: string; note?: string; campaignId?: string };
export type CallResult = { prospectId: string; name: string; outcome: CallOutcome; leadId: string | null };

export async function logConnectedCall(db: Db, actor: Actor, input: CallInput, now = new Date()): Promise<CallResult> {
  if (!(CALL_OUTCOMES as readonly string[]).includes(String(input.outcome))) throw new ProspectorError("Choose what they said: interested or not interested.", "outcome");
  const outcome = input.outcome as CallOutcome;
  if (!String(input.business ?? "").trim()) throw new ProspectorError("Enter the business name.", "name");
  if (!String(input.contactName ?? "").trim()) throw new ProspectorError("Enter the name of the person you spoke to.", "contactName");
  if (!String(input.phone ?? "").trim()) throw new ProspectorError("Enter the number you called.", "phone");
  const added = await addProspect(db, actor, { name: input.business, contactName: input.contactName, phone: input.phone, country: input.country, source: "COLD_CALL", note: input.note, campaignId: input.campaignId }, now);
  const r = await logOutreach(db, actor, added.id, { outcome, channel: "CALL", result: "SPOKE", note: input.note, now });
  return { prospectId: added.id, name: added.name, outcome, leadId: r.leadId };
}

const CONNECTED = { channel: "CALL", result: "SPOKE" } as const;

// One person's connected calls between two instants (a company-local day from dayBounds)
export async function connectedCallCount(db: Db, organizationId: string, userId: string, from: Date, to: Date): Promise<number> {
  const rows = await db.prospectOutreach.findMany({ where: { organizationId, userId, ...CONNECTED, createdAt: { gte: from, lt: to } }, distinct: ["prospectId"], select: { prospectId: true } });
  return rows.length;
}

// Everyone's, for the end-of-day scorecards
export async function connectedCallCounts(db: Db, organizationId: string, from: Date, to: Date): Promise<Map<string, number>> {
  const rows = await db.prospectOutreach.findMany({ where: { organizationId, ...CONNECTED, createdAt: { gte: from, lt: to } }, distinct: ["userId", "prospectId"], select: { userId: true } });
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.userId, (m.get(r.userId) ?? 0) + 1);
  return m;
}
