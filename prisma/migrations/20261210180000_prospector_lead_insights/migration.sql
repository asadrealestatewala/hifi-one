-- Prospector lead insights: reviews, AI insights, emails from websites, Google Sheet copy. Additive only.
ALTER TABLE "ProspectSearch" ADD COLUMN "enrichStatus" TEXT, ADD COLUMN "enrichNote" TEXT, ADD COLUMN "enrichedAt" TIMESTAMP(3), ADD COLUMN "sheetSyncedAt" TIMESTAMP(3);
ALTER TABLE "Prospect" ADD COLUMN "reviews" JSONB, ADD COLUMN "insights" JSONB, ADD COLUMN "insightsAt" TIMESTAMP(3), ADD COLUMN "emailSource" TEXT;
ALTER TABLE "ProspectorSettings" ADD COLUMN "sheetId" TEXT, ADD COLUMN "sheetTab" TEXT, ADD COLUMN "sheetError" TEXT;
ALTER TABLE "ProspectWebsiteCheck" ADD COLUMN "emails" TEXT;
