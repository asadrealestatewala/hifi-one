-- BDE and Deployment Agent commissions for SaaS Solution subscriptions (additive only)
-- AlterTable
ALTER TABLE "CommissionEntry" ADD COLUMN     "monthNo" INTEGER,
ADD COLUMN     "payoutOn" TEXT,
ADD COLUMN     "stage" TEXT,
ADD COLUMN     "subscriptionId" TEXT;

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "bdeUserId" TEXT,
ADD COLUMN     "deploymentAgentId" TEXT,
ADD COLUMN     "goLiveAt" TIMESTAMP(3),
ADD COLUMN     "goLiveById" TEXT,
ADD COLUMN     "goLiveNote" TEXT,
ADD COLUMN     "productId" TEXT,
ADD COLUMN     "productSetAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "SolutionPayRate" (
    "productId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "bdeFirstPct" DECIMAL(6,2) NOT NULL DEFAULT 50,
    "bdeMonthlyPct" DECIMAL(6,2) NOT NULL DEFAULT 10,
    "bdeMonthlyUntil" INTEGER NOT NULL DEFAULT 6,
    "bdeYearlyBonusPct" DECIMAL(6,2) NOT NULL DEFAULT 50,
    "deployGoLivePct" DECIMAL(6,2) NOT NULL DEFAULT 25,
    "deployRetentionPct" DECIMAL(6,2) NOT NULL DEFAULT 25,
    "deployRetentionMonth" INTEGER NOT NULL DEFAULT 3,
    "capCurrency" TEXT NOT NULL DEFAULT 'PKR',
    "capBde" DECIMAL(14,2) NOT NULL DEFAULT 60000,
    "capDeploy" DECIMAL(14,2) NOT NULL DEFAULT 30000,
    "refundDays" INTEGER NOT NULL DEFAULT 14,
    "payoutDay" INTEGER NOT NULL DEFAULT 5,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SolutionPayRate_pkey" PRIMARY KEY ("productId")
);

-- CreateIndex
CREATE INDEX "SolutionPayRate_organizationId_idx" ON "SolutionPayRate"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "CommissionEntry_subscriptionId_role_stage_monthNo_key" ON "CommissionEntry"("subscriptionId", "role", "stage", "monthNo");

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_productId_fkey" FOREIGN KEY ("productId") REFERENCES "SaasProduct"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SolutionPayRate" ADD CONSTRAINT "SolutionPayRate_productId_fkey" FOREIGN KEY ("productId") REFERENCES "SaasProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;

