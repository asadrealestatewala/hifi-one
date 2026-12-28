-- Data only, no schema change. Asad, 2026-12-28: "Can send this as a notification from HR in notification tab?" / "To her":
-- the "How to log your calls" instructions for Naghma Riaz (employee 10201), after PR 244 set her 80 connected calls a day.
-- Sent the way HR > Circulars sends to chosen people (src/lib/circulars.ts sendCircular, audience PEOPLE): one Circular row
-- for Naghma only, her recipient row (popup until she presses "I have read this", read tracking for HR), and an in-app
-- notification in her Notifications tab with a preview, linking to My circulars where the full text shows with its line
-- breaks. Sent by an active HR Manager or HR Coordinator (Asad if there is none). A data migration cannot send the phone push
-- that notify() sends. Fixed id, so it is sent once: safe to re-run.

DO $$
DECLARE
  v_org   text;
  v_user  text;
  v_actor text;
  v_id    text := 'circ_naghma_log_calls_20261228';
  v_title text := 'How to log your calls';
  v_body  text := $body$Your daily target is 80 connected calls to real estate businesses, pitching our Agentify ERP. Please start today.

1. Search Google for real estate agencies and call them.
2. When someone picks up, pitch Agentify ERP.
3. Right after the call, open Prospector: https://hifimarketing.co/leads/prospector
4. Press "Log a call" and fill in:
   - Business name
   - Person you spoke to
   - Number you called
   - What did they say (Interested or Not interested)
   - Note (optional): what they need and when to follow up
5. Press "Log call" to save.

Interested: it becomes your lead, so please follow up. Not interested: it is saved as a prospect. Both count towards your 80.

Please remember:
- Only log calls that were picked up. Unanswered calls do not count.
- Each number can be added only once. If it is already in the system, it will be refused, so move on to the next business.
- Log each call straight away, not at the end of the day.

You can see your progress on your My day page, for example 25 / 80. If you don't see the "Log a call" button, refresh the page.

HR Department, Hifi Marketing and Technologies$body$;
BEGIN
  SELECT c."organizationId" INTO v_org FROM "Client" c WHERE c."code" = 'C-0002' LIMIT 1;
  IF v_org IS NULL THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM "Circular" WHERE "id" = v_id) THEN RETURN; END IF;

  SELECT u."id" INTO v_user FROM "User" u
  WHERE u."organizationId" = v_org AND u."userType" = 'EMPLOYEE' AND u."active"
    AND (lower(u."email") = 'naghmariaz14@gmail.com' OR u."name" ILIKE 'naghma%riaz%')
  ORDER BY (lower(u."email") = 'naghmariaz14@gmail.com') DESC NULLS LAST, u."createdAt"
  LIMIT 1;
  IF v_user IS NULL THEN RETURN; END IF;

  SELECT u."id" INTO v_actor FROM "User" u
  JOIN "UserRole" ur ON ur."userId" = u."id" JOIN "Role" r ON r."id" = ur."roleId"
  WHERE u."organizationId" = v_org AND u."userType" = 'EMPLOYEE' AND u."active" AND r."key" IN ('HR_MANAGER', 'HR_COORDINATOR')
  ORDER BY (r."key" = 'HR_MANAGER') DESC, u."createdAt" LIMIT 1;
  IF v_actor IS NULL THEN
    SELECT u."id" INTO v_actor FROM "User" u
    WHERE u."organizationId" = v_org AND u."userType" = 'EMPLOYEE' AND u."active" AND u."name" ILIKE '%Asad%'
    ORDER BY u."createdAt" LIMIT 1;
  END IF;
  IF v_actor IS NULL THEN RETURN; END IF;

  INSERT INTO "Circular" ("id", "organizationId", "kind", "title", "body", "audience", "audienceLabel", "sentById", "createdAt")
  VALUES (v_id, v_org, 'GENERAL', v_title, v_body, 'PEOPLE', '1 chosen person', v_actor, CURRENT_TIMESTAMP);

  INSERT INTO "CircularRecipient" ("id", "circularId", "userId", "createdAt")
  VALUES ('c' || substr(md5(random()::text || clock_timestamp()::text), 1, 24), v_id, v_user, CURRENT_TIMESTAMP);

  INSERT INTO "Notification" ("id", "userId", "kind", "title", "body", "link", "dedupeKey", "createdAt")
  VALUES ('c' || substr(md5(random()::text || clock_timestamp()::text), 1, 24), v_user, 'circular', 'Circular: ' || v_title,
          left(v_body, 157) || '…', '/me/circulars', 'circular:' || v_id, CURRENT_TIMESTAMP)
  ON CONFLICT ("userId", "dedupeKey") DO NOTHING;

  INSERT INTO "AuditLog" ("id", "organizationId", "actorId", "action", "entity", "entityId", "before", "after", "createdAt")
  VALUES ('c' || substr(md5(random()::text || clock_timestamp()::text), 1, 24), v_org, v_actor, 'circular.send', 'Circular', v_id,
          NULL, jsonb_build_object('title', v_title, 'audience', 'PEOPLE', 'recipients', 1, 'via', 'data migration 2026-12-28'),
          CURRENT_TIMESTAMP);
END $$;
