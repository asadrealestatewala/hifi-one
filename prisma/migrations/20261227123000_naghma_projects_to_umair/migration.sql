-- Data only, no schema change. Asad, 2026-12-27, after Naghma Riaz moved from Project Manager to Sales Agent (#239):
-- "Those shall be issued to Umair Qayyum" (her client projects).
-- Mirrors src/lib/project-manager.ts setProjectManager for every OPEN project (not COMPLETED or CANCELLED) she manages:
--   manager becomes Umair Qayyum (employee 9206); Umair joins the team as "Project manager"; Naghma stays on the team
--   (keeps her tasks and history) with the manager label removed; Umair gets an in-app notification per project.
-- Clients whose project manager or support manager is Naghma move to Umair too (client portal, weekly reviews, digests).
-- Closed projects keep the manager they finished with. Her open tasks are not reassigned here.
-- One audit row per change. Safe to re-run: nothing is left pointing at Naghma after the first run.

DO $$
DECLARE
  v_org   text;
  v_from  text;
  v_to    text;
  v_actor text;
  r       record;
BEGIN
  SELECT c."organizationId" INTO v_org FROM "Client" c WHERE c."code" = 'C-0002' LIMIT 1;
  IF v_org IS NULL THEN RETURN; END IF;

  SELECT u."id" INTO v_from FROM "User" u
  WHERE u."organizationId" = v_org AND u."userType" = 'EMPLOYEE'
    AND (lower(u."email") = 'naghmariaz14@gmail.com' OR u."name" ILIKE 'naghma%riaz%')
  ORDER BY (lower(u."email") = 'naghmariaz14@gmail.com') DESC NULLS LAST, u."active" DESC, u."createdAt"
  LIMIT 1;

  SELECT u."id" INTO v_to FROM "User" u
  WHERE u."organizationId" = v_org AND u."userType" = 'EMPLOYEE' AND u."active" AND u."name" ILIKE 'umair%qayyum%'
  ORDER BY u."createdAt" LIMIT 1;

  IF v_from IS NULL OR v_to IS NULL OR v_from = v_to THEN RETURN; END IF;

  SELECT u."id" INTO v_actor FROM "User" u
  WHERE u."organizationId" = v_org AND u."userType" = 'EMPLOYEE' AND u."active" AND u."name" ILIKE '%Asad%'
  ORDER BY u."createdAt" LIMIT 1;

  -- Projects
  FOR r IN
    SELECT p."id", p."name", p."number" FROM "Project" p
    WHERE p."organizationId" = v_org AND p."managerId" = v_from AND p."status" NOT IN ('COMPLETED', 'CANCELLED')
  LOOP
    UPDATE "Project" SET "managerId" = v_to, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = r."id";

    INSERT INTO "ProjectMember" ("projectId", "userId", "role") VALUES (r."id", v_to, 'Project manager')
    ON CONFLICT ("projectId", "userId") DO UPDATE SET "role" = 'Project manager';

    UPDATE "ProjectMember" SET "role" = NULL
    WHERE "projectId" = r."id" AND "userId" = v_from AND lower(trim(COALESCE("role", ''))) = 'project manager';

    INSERT INTO "Notification" ("id", "userId", "kind", "title", "body", "link", "createdAt")
    VALUES ('c' || substr(md5(random()::text || clock_timestamp()::text), 1, 24), v_to, 'project.manager_changed',
            'You now manage the project ' || r."name", r."number", '/projects/' || r."id", CURRENT_TIMESTAMP);

    INSERT INTO "AuditLog" ("id", "organizationId", "actorId", "action", "entity", "entityId", "before", "after", "createdAt")
    VALUES ('c' || substr(md5(random()::text || clock_timestamp()::text), 1, 24), v_org, v_actor, 'project.manager_changed', 'Project', r."id",
            jsonb_build_object('managerId', v_from), jsonb_build_object('managerId', v_to, 'via', 'data migration 2026-12-27'),
            CURRENT_TIMESTAMP);
  END LOOP;

  -- Clients (project manager and support manager)
  FOR r IN
    SELECT c."id", c."projectManagerId", c."supportManagerId" FROM "Client" c
    WHERE c."organizationId" = v_org AND (c."projectManagerId" = v_from OR c."supportManagerId" = v_from)
  LOOP
    UPDATE "Client" SET
      "projectManagerId" = CASE WHEN "projectManagerId" = v_from THEN v_to ELSE "projectManagerId" END,
      "supportManagerId" = CASE WHEN "supportManagerId" = v_from THEN v_to ELSE "supportManagerId" END
    WHERE "id" = r."id";

    INSERT INTO "AuditLog" ("id", "organizationId", "actorId", "action", "entity", "entityId", "before", "after", "createdAt")
    VALUES ('c' || substr(md5(random()::text || clock_timestamp()::text), 1, 24), v_org, v_actor, 'client.update', 'Client', r."id",
            jsonb_build_object('projectManagerId', r."projectManagerId", 'supportManagerId', r."supportManagerId"),
            jsonb_build_object(
              'projectManagerId', CASE WHEN r."projectManagerId" = v_from THEN v_to ELSE r."projectManagerId" END,
              'supportManagerId', CASE WHEN r."supportManagerId" = v_from THEN v_to ELSE r."supportManagerId" END,
              'via', 'data migration 2026-12-27'),
            CURRENT_TIMESTAMP);
  END LOOP;
END $$;
