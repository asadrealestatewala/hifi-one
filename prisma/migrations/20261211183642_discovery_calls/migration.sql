-- CreateTable
CREATE TABLE "DiscoverySettings" (
    "organizationId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "hostName" TEXT NOT NULL DEFAULT 'Sarah Khan',
    "hostTitle" TEXT NOT NULL DEFAULT 'Co-Founder',
    "hostPhotoUrl" TEXT DEFAULT '/site/discovery/host.jpg',
    "hostUserId" TEXT,
    "mailboxId" TEXT,
    "dailyCap" INTEGER NOT NULL DEFAULT 30,
    "backfillDays" INTEGER NOT NULL DEFAULT 90,
    "backfillFrom" TIMESTAMP(3),
    "daysAhead" INTEGER NOT NULL DEFAULT 10,
    "lunchStart" TEXT NOT NULL DEFAULT '13:00',
    "clientEarliest" TEXT NOT NULL DEFAULT '08:00',
    "clientLatest" TEXT NOT NULL DEFAULT '20:00',
    "nudgeDays" TEXT NOT NULL DEFAULT '2,5',
    "bookedStageId" TEXT,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiscoverySettings_pkey" PRIMARY KEY ("organizationId")
);

-- CreateTable
CREATE TABLE "DiscoveryInvite" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "backfill" BOOLEAN NOT NULL DEFAULT false,
    "stopReason" TEXT,
    "sentAt" TIMESTAMP(3),
    "emailMessageId" TEXT,
    "firstOpenedAt" TIMESTAMP(3),
    "lastOpenedAt" TIMESTAMP(3),
    "openCount" INTEGER NOT NULL DEFAULT 0,
    "firstClickedAt" TIMESTAMP(3),
    "clickCount" INTEGER NOT NULL DEFAULT 0,
    "nudgesSent" INTEGER NOT NULL DEFAULT 0,
    "lastNudgeAt" TIMESTAMP(3),
    "failures" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiscoveryInvite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiscoveryBooking" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "inviteId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "hostId" TEXT NOT NULL,
    "meetingId" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "durationMin" INTEGER NOT NULL,
    "clientTimezone" TEXT NOT NULL,
    "note" TEXT,
    "whatsapp" TEXT,
    "status" TEXT NOT NULL DEFAULT 'BOOKED',
    "cancelledBy" TEXT,
    "reminded24At" TIMESTAMP(3),
    "reminded1At" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiscoveryBooking_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DiscoveryInvite_leadId_key" ON "DiscoveryInvite"("leadId");

-- CreateIndex
CREATE UNIQUE INDEX "DiscoveryInvite_token_key" ON "DiscoveryInvite"("token");

-- CreateIndex
CREATE INDEX "DiscoveryInvite_organizationId_status_createdAt_idx" ON "DiscoveryInvite"("organizationId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DiscoveryBooking_meetingId_key" ON "DiscoveryBooking"("meetingId");

-- CreateIndex
CREATE INDEX "DiscoveryBooking_organizationId_status_startsAt_idx" ON "DiscoveryBooking"("organizationId", "status", "startsAt");

-- CreateIndex
CREATE INDEX "DiscoveryBooking_hostId_startsAt_idx" ON "DiscoveryBooking"("hostId", "startsAt");

-- CreateIndex
CREATE INDEX "DiscoveryBooking_leadId_idx" ON "DiscoveryBooking"("leadId");

-- AddForeignKey
ALTER TABLE "DiscoveryBooking" ADD CONSTRAINT "DiscoveryBooking_inviteId_fkey" FOREIGN KEY ("inviteId") REFERENCES "DiscoveryInvite"("id") ON DELETE CASCADE ON UPDATE CASCADE;
