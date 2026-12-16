-- Content plan import, creator due dates and posted links. Additive only.
ALTER TABLE "ContentItem" ADD COLUMN "dueDate" TEXT;
ALTER TABLE "ContentItem" ADD COLUMN "postedUrl" TEXT;
ALTER TABLE "ContentItem" ADD COLUMN "importRef" TEXT;
CREATE UNIQUE INDEX "ContentItem_clientId_importRef_key" ON "ContentItem"("clientId", "importRef");
