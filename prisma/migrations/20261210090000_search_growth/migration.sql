-- CreateTable
CREATE TABLE "SearchDaily" (
    "organizationId" TEXT NOT NULL,
    "engine" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "clicks" INTEGER NOT NULL,
    "impressions" INTEGER NOT NULL,
    "position" DOUBLE PRECISION NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SearchDaily_pkey" PRIMARY KEY ("organizationId","engine","date","country")
);

-- CreateTable
CREATE TABLE "SearchTerm" (
    "organizationId" TEXT NOT NULL,
    "engine" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "term" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "clicks" INTEGER NOT NULL,
    "impressions" INTEGER NOT NULL,
    "position" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "SearchTerm_pkey" PRIMARY KEY ("organizationId","engine","date","kind","term","country")
);

-- CreateTable
CREATE TABLE "VisitDaily" (
    "organizationId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "medium" TEXT NOT NULL,
    "sessions" INTEGER NOT NULL,
    "users" INTEGER NOT NULL,
    "engaged" INTEGER NOT NULL,

    CONSTRAINT "VisitDaily_pkey" PRIMARY KEY ("organizationId","date","country","source","medium")
);

-- CreateTable
CREATE TABLE "SearchSync" (
    "organizationId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "lastRunAt" TIMESTAMP(3) NOT NULL,
    "lastOkAt" TIMESTAMP(3),
    "lastError" TEXT,
    "rows" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SearchSync_pkey" PRIMARY KEY ("organizationId","provider")
);

-- CreateIndex
CREATE INDEX "SearchDaily_organizationId_date_idx" ON "SearchDaily"("organizationId", "date");

-- CreateIndex
CREATE INDEX "SearchTerm_organizationId_kind_date_idx" ON "SearchTerm"("organizationId", "kind", "date");

-- CreateIndex
CREATE INDEX "VisitDaily_organizationId_date_idx" ON "VisitDaily"("organizationId", "date");


-- Registers the Search growth permission and gives it to Super Admin, CEO and CMO. Safe to run twice; other roles get it in the Roles screen.
INSERT INTO "Permission" ("id", "key", "description") VALUES
  ('perm_search_view', 'search.view', 'View search growth: website leads by country and source, Google and Bing search figures, visits from AI answers')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id" FROM "Role" r, "Permission" p
WHERE p."key" = 'search.view' AND r."key" IN ('SUPER_ADMIN', 'CEO', 'CMO')
ON CONFLICT DO NOTHING;
