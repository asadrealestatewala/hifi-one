-- Over-the-air updates of the mobile app (additive)
CREATE TABLE "AppUpdate" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "platform" TEXT NOT NULL DEFAULT 'ANDROID',
    "runtimeVersion" TEXT NOT NULL,
    "appVersion" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL DEFAULT 'UPDATE',
    "notes" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "size" INTEGER NOT NULL DEFAULT 0,
    "isLive" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "liveAt" TIMESTAMP(3),
    CONSTRAINT "AppUpdate_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AppUpdate_organizationId_platform_runtimeVersion_isLive_idx" ON "AppUpdate"("organizationId", "platform", "runtimeVersion", "isLive");
CREATE INDEX "AppUpdate_organizationId_createdAt_idx" ON "AppUpdate"("organizationId", "createdAt");
