-- Reel stats Phase 1: a tracked link can belong straight to a Client, without an influencer campaign. Additive only.
ALTER TABLE "CloutPost" ALTER COLUMN "cloutCampaignId" DROP NOT NULL;
ALTER TABLE "CloutPost" ADD COLUMN "clientId" TEXT;
ALTER TABLE "CloutPost" ADD COLUMN "addedByClient" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "CloutQuota" ADD COLUMN "linkLimit" INTEGER NOT NULL DEFAULT 25;

-- Existing posts take their campaign's Client, so the Client field is the one bucket for quotas, limits and the portal
UPDATE "CloutPost" p SET "clientId" = c."clientId" FROM "CloutCampaign" c WHERE p."cloutCampaignId" = c."id" AND c."clientId" IS NOT NULL;

CREATE INDEX "CloutPost_organizationId_clientId_idx" ON "CloutPost"("organizationId", "clientId");
ALTER TABLE "CloutPost" ADD CONSTRAINT "CloutPost_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;
