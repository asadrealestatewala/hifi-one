import { db } from "@/lib/db";
import { appMenu, type PortalFacts } from "@/lib/app-menu";
import { isResponse, json, mobileKind, requireMobileAccount } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

// The app's Menu: every website screen the signed-in person may open, from the same permissions and portal rules as the
// website. The portal facts are read for the person's own record only (client, earner), never from the request.
export async function GET(req: Request) {
  const a = await requireMobileAccount(req);
  if (isResponse(a)) return a;
  const { user } = a;
  const kind = mobileKind(user)!;
  const facts: PortalFacts = {};
  if (kind === "client" && user.clientId) {
    const [clout, agreements] = await Promise.all([
      db.cloutCampaign.count({ where: { clientId: user.clientId } }),
      db.contract.count({ where: { clientId: user.clientId, sharedWithClient: true } }),
    ]);
    facts.cloutPosts = clout > 0;
    facts.agreements = agreements > 0;
  }
  if (kind === "partner") {
    const earner = await db.earner.findFirst({ where: { userId: user.id, organizationId: user.organizationId, status: "ACTIVE" }, select: { id: true, billingClientId: true } });
    if (!earner) return json({ error: "Your partner account is not active yet. Please contact Hifi." }, 403);
    facts.resale = (await db.partnerResaleTerm.count({ where: { earnerId: earner.id, model: "RESALE" } })) > 0;
    facts.billing = !!earner.billingClientId;
  }
  return json(appMenu(kind, user.permissions, facts));
}
