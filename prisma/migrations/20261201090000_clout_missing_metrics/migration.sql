-- Which of views, likes and comments the platform did not give at the last check, so screens show "not shown" instead of 0
ALTER TABLE "CloutPost" ADD COLUMN "missingMetrics" TEXT[] DEFAULT ARRAY[]::TEXT[];
