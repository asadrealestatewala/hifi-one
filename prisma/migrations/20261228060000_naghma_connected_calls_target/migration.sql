-- Data only, no schema change. Asad, 2026-12-28: "Provide Naghma with 80 prospects target today in portal from HR" /
-- "She shall add 80 prospects today with their names, contact numbers and business names" / "Shall reach out to 80 real
-- estate businesses for Agentify ERP pitch" / "this will be a total of 80 calls per day, not 160" (connected calls only).
-- Naghma Riaz (employee 10201, Sales Agent since #239) gets the daily Prospector target a sales manager sets in
-- Prospector > Sales team (SalesAgentProfile, see src/lib/field-visits.ts setAgentProfile):
--   solution Agentify ERP, OFFICE agent, daily target 80.
-- For an office agent the target counts connected calls (src/lib/connected-calls.ts, DECISIONS.md 2026-12-28): each picked-up
-- call to a distinct business, logged with "Log a call" in Prospector (Not interested = closed prospect, Interested = lead).
-- It shows on her My day page under "My target today" as "Agentify ERP connected calls" and in her end-of-day scorecard.
-- She also gets an in-app notification from HR. The audit row is by an active HR Manager or
-- HR Coordinator (Asad if there is none). Safe to re-run: nothing changes once the profile matches, and the notification
-- has a dedupe key. Change or undo: Prospector > Sales team in the app.

DO $$
DECLARE
  v_org     text;
  v_user    text;
  v_actor   text;
  v_product text;
  v_before  jsonb;
BEGIN
  SELECT c."organizationId" INTO v_org FROM "Client" c WHERE c."code" = 'C-0002' LIMIT 1;
  IF v_org IS NULL THEN RETURN; END IF;

  SELECT u."id" INTO v_user FROM "User" u
  WHERE u."organizationId" = v_org AND u."userType" = 'EMPLOYEE'
    AND (lower(u."email") = 'naghmariaz14@gmail.com' OR u."name" ILIKE 'naghma%riaz%')
  ORDER BY (lower(u."email") = 'naghmariaz14@gmail.com') DESC NULLS LAST, u."active" DESC, u."createdAt"
  LIMIT 1;
  IF v_user IS NULL THEN RETURN; END IF;

  SELECT p."id" INTO v_product FROM "SaasProduct" p WHERE p."organizationId" = v_org AND p."code" = 'AGENTIFY';

  SELECT u."id" INTO v_actor FROM "User" u
  JOIN "UserRole" ur ON ur."userId" = u."id" JOIN "Role" r ON r."id" = ur."roleId"
  WHERE u."organizationId" = v_org AND u."userType" = 'EMPLOYEE' AND u."active" AND r."key" IN ('HR_MANAGER', 'HR_COORDINATOR')
  ORDER BY (r."key" = 'HR_MANAGER') DESC, u."createdAt" LIMIT 1;
  IF v_actor IS NULL THEN
    SELECT u."id" INTO v_actor FROM "User" u
    WHERE u."organizationId" = v_org AND u."userType" = 'EMPLOYEE' AND u."active" AND u."name" ILIKE '%Asad%'
    ORDER BY u."createdAt" LIMIT 1;
  END IF;

  SELECT jsonb_build_object('productId', p."productId", 'kind', p."kind", 'dailyVisitTarget', p."dailyVisitTarget") INTO v_before
  FROM "SalesAgentProfile" p WHERE p."organizationId" = v_org AND p."userId" = v_user;

  IF v_before IS NOT DISTINCT FROM jsonb_build_object('productId', v_product, 'kind', 'OFFICE', 'dailyVisitTarget', 80) THEN RETURN; END IF;

  INSERT INTO "SalesAgentProfile" ("organizationId", "userId", "productId", "kind", "dailyVisitTarget", "updatedById", "updatedAt", "createdAt")
  VALUES (v_org, v_user, v_product, 'OFFICE', 80, v_actor, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
  ON CONFLICT ("organizationId", "userId") DO UPDATE SET
    "productId" = EXCLUDED."productId", "kind" = 'OFFICE', "dailyVisitTarget" = 80, "updatedById" = v_actor, "updatedAt" = CURRENT_TIMESTAMP;

  INSERT INTO "Notification" ("id", "userId", "kind", "title", "body", "link", "dedupeKey", "createdAt")
  VALUES ('c' || substr(md5(random()::text || clock_timestamp()::text), 1, 24), v_user, 'hr.target_set',
          'HR: your target is 80 connected calls a day, starting today',
          'Find real estate businesses on Google, call them and pitch Agentify ERP. After every call that is picked up, press Log a call in Prospector and enter the business name, the person you spoke to, their number and whether they are interested (it becomes your lead) or not interested (it stays a prospect). Unanswered calls are not logged and do not count. A number already in the CRM cannot be added again. Your progress shows on My day.',
          '/leads/prospector', 'hr-connected-calls-80-2026-12-28', CURRENT_TIMESTAMP)
  ON CONFLICT ("userId", "dedupeKey") DO NOTHING;

  INSERT INTO "AuditLog" ("id", "organizationId", "actorId", "action", "entity", "entityId", "before", "after", "createdAt")
  VALUES ('c' || substr(md5(random()::text || clock_timestamp()::text), 1, 24), v_org, v_actor, 'field.agent.save', 'SalesAgentProfile', v_user,
          v_before,
          jsonb_build_object('productId', v_product, 'kind', 'OFFICE', 'dailyVisitTarget', 80, 'via', 'data migration 2026-12-28 (HR)'),
          CURRENT_TIMESTAMP);
END $$;
