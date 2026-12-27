-- Data only, no schema change. Asad, 2026-12-27, after #239 (Naghma Riaz is a Sales Agent) and #240 (her projects to
-- Umair Qayyum): "Yes, move those too as well. She shall just have Sales agent portal now".
-- For every OPEN project (not COMPLETED or CANCELLED), mirroring removeProjectMember with handover "reassign"
-- (src/lib/project-manager.ts):
--   her unfinished tasks (status not DONE) go to Umair (assignedAt now, her My week plan cleared);
--   Umair joins the team if he is not on it; Naghma is taken off the team.
-- Umair gets one in-app notification per project with tasks moved; Naghma gets "You were taken off the project".
-- Projects she still manages are skipped (none expected after #240). Closed projects keep their team and history.
-- Finished tasks, logged time and comments keep her name. One audit row per project. Safe to re-run.

DO $$
DECLARE
  v_org   text;
  v_from  text;
  v_to    text;
  v_actor text;
  v_n     int;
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

  FOR r IN
    SELECT p."id", p."name", p."number" FROM "Project" p
    WHERE p."organizationId" = v_org AND p."status" NOT IN ('COMPLETED', 'CANCELLED') AND p."managerId" <> v_from
      AND (EXISTS (SELECT 1 FROM "ProjectMember" m WHERE m."projectId" = p."id" AND m."userId" = v_from)
           OR EXISTS (SELECT 1 FROM "Task" t WHERE t."projectId" = p."id" AND t."assigneeId" = v_from AND t."status" <> 'DONE'))
  LOOP
    INSERT INTO "ProjectMember" ("projectId", "userId") VALUES (r."id", v_to) ON CONFLICT ("projectId", "userId") DO NOTHING;

    UPDATE "Task" SET "assigneeId" = v_to, "assignedAt" = CURRENT_TIMESTAMP, "plannedFor" = NULL, "planOrder" = NULL,
                      "updatedAt" = CURRENT_TIMESTAMP
    WHERE "projectId" = r."id" AND "assigneeId" = v_from AND "status" <> 'DONE';
    GET DIAGNOSTICS v_n = ROW_COUNT;

    DELETE FROM "ProjectMember" WHERE "projectId" = r."id" AND "userId" = v_from;

    IF v_n > 0 THEN
      INSERT INTO "Notification" ("id", "userId", "kind", "title", "body", "link", "createdAt")
      VALUES ('c' || substr(md5(random()::text || clock_timestamp()::text), 1, 24), v_to, 'task.assigned',
              v_n || CASE WHEN v_n = 1 THEN ' task' ELSE ' tasks' END || ' handed to you on ' || r."name",
              r."number" || ': from Naghma Riaz', '/projects/' || r."id", CURRENT_TIMESTAMP);
    END IF;

    INSERT INTO "Notification" ("id", "userId", "kind", "title", "body", "createdAt")
    VALUES ('c' || substr(md5(random()::text || clock_timestamp()::text), 1, 24), v_from, 'project.member_removed',
            'You were taken off the project ' || r."name", r."number", CURRENT_TIMESTAMP);

    INSERT INTO "AuditLog" ("id", "organizationId", "actorId", "action", "entity", "entityId", "before", "after", "createdAt")
    VALUES ('c' || substr(md5(random()::text || clock_timestamp()::text), 1, 24), v_org, v_actor, 'project.member_removed', 'Project', r."id",
            jsonb_build_object('userId', v_from),
            jsonb_build_object('handover', 'reassign', 'toUserId', v_to, 'tasksReassigned', v_n, 'via', 'data migration 2026-12-27'),
            CURRENT_TIMESTAMP);
  END LOOP;
END $$;
