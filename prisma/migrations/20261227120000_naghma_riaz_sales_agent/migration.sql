-- Data only, no schema change. Asad, 2026-12-27: "Create Naghma Riaz user as sales agent" / "Who was previously a
-- project manger" / "Do it through code".
-- Naghma Riaz (employee ID 10201, register email naghmariaz14@gmail.com) keeps ONE staff login:
-- 1. If her staff account exists (matched by that email, or by the name Naghma Riaz), her roles become Sales Agent only
--    (Project Manager and any other role are removed), the account is made active, and any onboarding gate is approved.
-- 2. If no account exists, one is created with Sales Agent only and no usable password: she sets her own password with
--    "Forgot your password?" on the sign-in page using naghmariaz14@gmail.com (or an admin sends a setup link from Users).
-- 3. Her open sessions are signed out so the new access applies at her next sign-in (same as Users > Roles > Save).
-- Client projects where she is still the manager are NOT changed here; they are reassigned separately.
-- Safe to re-run. Undo: Users > Naghma Riaz > Roles in the app.

DO $$
DECLARE
  v_org  text;
  v_user text;
  v_role text;
  v_actor text;
  v_before jsonb;
BEGIN
  SELECT c."organizationId" INTO v_org FROM "Client" c WHERE c."code" = 'C-0002' LIMIT 1;
  IF v_org IS NULL THEN RETURN; END IF;

  SELECT r."id" INTO v_role FROM "Role" r WHERE r."organizationId" = v_org AND r."key" = 'SALES_AGENT';
  IF v_role IS NULL THEN RETURN; END IF;

  SELECT u."id" INTO v_actor FROM "User" u
  WHERE u."organizationId" = v_org AND u."userType" = 'EMPLOYEE' AND u."active" AND u."name" ILIKE '%Asad%'
  ORDER BY u."createdAt" LIMIT 1;

  SELECT u."id" INTO v_user FROM "User" u
  WHERE u."organizationId" = v_org AND u."userType" = 'EMPLOYEE'
    AND (lower(u."email") = 'naghmariaz14@gmail.com' OR u."name" ILIKE 'naghma%riaz%')
  ORDER BY (lower(u."email") = 'naghmariaz14@gmail.com') DESC NULLS LAST, u."active" DESC, u."createdAt"
  LIMIT 1;

  IF v_user IS NULL THEN
    v_user := 'c' || substr(md5(random()::text || clock_timestamp()::text), 1, 24);
    INSERT INTO "User" ("id", "organizationId", "email", "name", "passwordHash", "active", "userType", "createdAt", "updatedAt")
    SELECT v_user, v_org, 'naghmariaz14@gmail.com', 'Naghma Riaz', '!no-password-set', true, 'EMPLOYEE', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
    WHERE NOT EXISTS (SELECT 1 FROM "User" x WHERE lower(x."email") = 'naghmariaz14@gmail.com');
    IF NOT FOUND THEN RETURN; END IF; -- the email belongs to a non-staff account; leave it for a person to sort out
    v_before := jsonb_build_object('created', true);
  ELSE
    SELECT jsonb_build_object('roles', COALESCE(jsonb_agg(r."key" ORDER BY r."key"), '[]'::jsonb),
                              'active', (SELECT u."active" FROM "User" u WHERE u."id" = v_user))
      INTO v_before
    FROM "UserRole" ur JOIN "Role" r ON r."id" = ur."roleId" WHERE ur."userId" = v_user;
    -- Nothing to do when she is already a Sales Agent only and active (re-run)
    IF v_before = jsonb_build_object('roles', jsonb_build_array('SALES_AGENT'), 'active', true) THEN RETURN; END IF;
  END IF;

  DELETE FROM "UserRole" WHERE "userId" = v_user;
  INSERT INTO "UserRole" ("userId", "roleId") VALUES (v_user, v_role);
  UPDATE "User" SET "active" = true, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = v_user;
  UPDATE "OnboardingRequest" SET "status" = 'APPROVED', "decidedById" = v_actor, "decidedAt" = CURRENT_TIMESTAMP, "updatedAt" = CURRENT_TIMESTAMP WHERE "userId" = v_user AND "status" <> 'APPROVED';
  UPDATE "Session" SET "revokedAt" = CURRENT_TIMESTAMP WHERE "userId" = v_user AND "revokedAt" IS NULL;

  INSERT INTO "AuditLog" ("id", "organizationId", "actorId", "action", "entity", "entityId", "before", "after", "createdAt")
  VALUES ('c' || substr(md5(random()::text || clock_timestamp()::text), 1, 24), v_org, v_actor, 'user.roles_changed', 'User', v_user,
          v_before, jsonb_build_object('roles', jsonb_build_array('SALES_AGENT'), 'active', true, 'via', 'data migration 2026-12-27'),
          CURRENT_TIMESTAMP);
END $$;
