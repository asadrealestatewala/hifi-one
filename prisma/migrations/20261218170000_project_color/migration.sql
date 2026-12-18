-- Friendliness Phase 3: optional project colour (additive; existing projects keep NULL and get a colour from their id)
ALTER TABLE "Project" ADD COLUMN "color" TEXT;
