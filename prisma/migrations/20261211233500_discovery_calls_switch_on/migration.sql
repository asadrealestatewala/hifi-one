-- Switch discovery call invites on (Asad, 2026-12-11: "Go ahead and send the mails to the leads captured through website").
-- Data only, no schema change. Sends from hello@ when that shared mailbox exists, the calls go to the "Hifi Marketing" staff
-- login when it exists (else the lead's salesperson, then the first manager), and a booked lead moves forward to "Interested".
-- Everything else keeps the defaults; all of it can be changed later in Leads > Discovery calls > Settings.
INSERT INTO "DiscoverySettings" ("organizationId", "enabled", "mailboxId", "hostUserId", "bookedStageId", "updatedAt")
SELECT o."id", true,
  (SELECT m."id" FROM "Mailbox" m WHERE m."organizationId" = o."id" AND m."address" = 'hello@hifimarketing.co' AND m."active" AND m."kind" <> 'PERSONAL' LIMIT 1),
  (SELECT u."id" FROM "User" u WHERE u."organizationId" = o."id" AND u."name" = 'Hifi Marketing' AND u."active" AND u."userType" = 'EMPLOYEE' ORDER BY u."createdAt" LIMIT 1),
  (SELECT s."id" FROM "PipelineStage" s WHERE s."organizationId" = o."id" AND s."name" = 'Interested' AND NOT s."isWon" AND NOT s."isLost" LIMIT 1),
  CURRENT_TIMESTAMP
FROM "Organization" o
ON CONFLICT ("organizationId") DO UPDATE SET
  "enabled" = true,
  "mailboxId" = COALESCE("DiscoverySettings"."mailboxId", EXCLUDED."mailboxId"),
  "hostUserId" = COALESCE("DiscoverySettings"."hostUserId", EXCLUDED."hostUserId"),
  "bookedStageId" = COALESCE("DiscoverySettings"."bookedStageId", EXCLUDED."bookedStageId"),
  "updatedAt" = CURRENT_TIMESTAMP;
