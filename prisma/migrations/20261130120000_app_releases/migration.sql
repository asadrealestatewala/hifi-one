-- CreateTable
CREATE TABLE "AppRelease" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "platform" TEXT NOT NULL DEFAULT 'ANDROID',
    "version" TEXT NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'UPLOADING',
    "expectedSize" INTEGER NOT NULL,
    "size" INTEGER NOT NULL DEFAULT 0,
    "chunks" INTEGER NOT NULL DEFAULT 0,
    "sha256" TEXT,
    "isCurrent" BOOLEAN NOT NULL DEFAULT false,
    "downloads" INTEGER NOT NULL DEFAULT 0,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" TIMESTAMP(3),

    CONSTRAINT "AppRelease_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AppRelease_organizationId_platform_isCurrent_idx" ON "AppRelease"("organizationId", "platform", "isCurrent");

-- CreateIndex
CREATE INDEX "AppRelease_organizationId_createdAt_idx" ON "AppRelease"("organizationId", "createdAt");
