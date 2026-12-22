-- Data only, no schema change. Asad, 2026-12-22: "add this to the project as we launched this SaaS as well with the name Edcora"
-- (brand guide Edcora_Brand_Guide.pdf, website edcora.co). Adds Edcora as a Solution (SaasProduct, code EDCORA) to every
-- organization that already has Solutions, last in the list, with its details page filled from the brand guide and edcora.co.
-- Safe to re-run: an organization that already has EDCORA is left as it is.

INSERT INTO "SaasProduct" (
  "id", "organizationId", "code", "name", "businessLabel", "website", "dailyVisitTarget", "active", "sortOrder",
  "tagline", "description", "targetCustomers", "keyFeatures", "pricing", "demoUrl", "pitchNotes", "createdAt", "updatedAt"
)
SELECT
  'edcora' || substr(md5(o."organizationId"), 1, 19), o."organizationId", 'EDCORA', 'Edcora', 'School, academy or institute', 'https://edcora.co', 40, true, o."nextOrder",
  'Run your institute from the core.',
  'Edcora is an all-in-one education management platform. Admissions, students, attendance, fees, exams and parent messages run from one record per student, so nothing is typed twice and nothing disagrees. English and Urdu. Built for the way institutes work in Pakistan: fees by month or by course, siblings, cash and bank payments at the counter, WhatsApp and SMS for parents.',
  E'School owners (1-5 branches)\nPrincipals and administrators\nAcademy and coaching centre owners\nColleges\nTraining institutes',
  E'Edcora Admissions: enquiries, online applications, admission, sibling linking\nEdcora Students: one record per student and family, Excel import\nEdcora Attendance: daily or by period, leave requests, absent alerts\nEdcora Fees: fee plans, discounts, instalments, late fees, vouchers with QR code and pay link, receipts, reminders\nEdcora Exams: marks, totals, grades, positions, result cards, date sheets\nEdcora Connect: notices and fee reminders by WhatsApp/SMS in English and Urdu\nEdcora Reports: owner dashboard, CSV reports\nSeveral campuses, staff logins with roles\nComing soon: Edcora AI (do not sell it as live)',
  'Rs 20-70 per student per month, depending on plan and size. Rate agreed on the free demo. Free setup and data import.',
  'https://edcora.co/demo',
  E'Say "Edcora" (capital E only), never EdCora or EDCORA. Lead with the outcome: today''s collection and outstanding fees on one screen. For academies: batches, short courses and per-course fees work as standard. Only pitch features that are live; Edcora AI is coming soon. Brand guide: Edcora_Brand_Guide.pdf. Contact: hello@edcora.co, +92 316 8080801.',
  NOW(), NOW()
FROM (
  SELECT "organizationId", MAX("sortOrder") + 1 AS "nextOrder" FROM "SaasProduct" GROUP BY "organizationId"
) o
WHERE NOT EXISTS (SELECT 1 FROM "SaasProduct" s WHERE s."organizationId" = o."organizationId" AND s."code" = 'EDCORA');
