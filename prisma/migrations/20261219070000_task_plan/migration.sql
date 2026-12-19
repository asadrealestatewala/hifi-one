-- Friendliness Phase 4 (My week): additive only.
ALTER TABLE "Task" ADD COLUMN "plannedFor" TIMESTAMP(3);
ALTER TABLE "Task" ADD COLUMN "planOrder" INTEGER;
ALTER TABLE "Task" ADD COLUMN "sortOrder" INTEGER;
CREATE INDEX "Task_assigneeId_plannedFor_idx" ON "Task"("assigneeId", "plannedFor");
