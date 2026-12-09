-- One row per action the mobile app sent from its offline Outbox, so an action sent twice (a dropped signal mid-send) is done once (additive)
CREATE TABLE "MobileReceipt" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientRef" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "resultId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MobileReceipt_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MobileReceipt_userId_clientRef_key" ON "MobileReceipt"("userId", "clientRef");
CREATE INDEX "MobileReceipt_createdAt_idx" ON "MobileReceipt"("createdAt");
