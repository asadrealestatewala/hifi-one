"use server";

import { redirect } from "next/navigation";
import { audit, requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { SolutionCommissionError, markGoLive } from "@/lib/solution-commissions";

const back = (kind: "error" | "msg", m: string): never => redirect(`/me/commissions?${kind}=${encodeURIComponent(m)}`);

// The Deployment Agent says their Client is using the Solution. Only the Client's own Deployment Agent can (the service checks).
export async function markLiveAction(formData: FormData): Promise<void> {
  const user = await requirePermission("commissions.own");
  const id = String(formData.get("id") ?? "");
  try {
    await markGoLive(db, { organizationId: user.organizationId, subscriptionId: id, actorId: user.id, note: String(formData.get("note") ?? ""), manager: false });
    await audit(user, { action: "subscription.go_live", entity: "Subscription", entityId: id });
  } catch (e) {
    if (e instanceof SolutionCommissionError) return back("error", e.message);
    throw e;
  }
  return back("msg", "Marked live. Your go-live commission is worked out once the Client's first invoice is paid.");
}
