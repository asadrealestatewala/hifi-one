-- Data only, no schema change. Asad, 2026-12-18 ("Add a company account instead of personal account";
-- "You can add through code"): 
-- 1. Add the company's Meezan PKR account (title "Hifi Marketing and Technologies") with its own ledger account,
--    and make it the PKR default so issued invoices print it instead of the personal account.
--    The previous PKR default stays active (old receipts still point to it); switch back in Settings > Bank accounts.
-- 2. HB Elan (C-0002): payment terms 1 day, so an invoice issued today is due tomorrow.
-- 3. HB Elan: a DRAFT invoice for 13 Dec 2026 - 12 Jan 2027, PKR 75,000, no tax. Asad reviews and presses Issue,
--    which assigns the number, posts it to the ledger and freezes the company and bank details.

-- 1. Company bank account
WITH org AS (
  SELECT c."organizationId" AS id FROM "Client" c WHERE c."code" = 'C-0002' LIMIT 1
), missing AS (
  SELECT org.id FROM org
  WHERE NOT EXISTS (SELECT 1 FROM "BankAccount" b WHERE b."organizationId" = org.id AND b."accountNumber" = '08330112018534')
), ledger AS (
  INSERT INTO "Account" ("id", "organizationId", "code", "name", "type", "active")
  SELECT 'c' || substr(md5(random()::text || clock_timestamp()::text), 1, 24), m.id,
    (SELECT (GREATEST(1099, COALESCE(MAX(a."code"::int), 1099)) + 1)::text FROM "Account" a
       WHERE a."organizationId" = m.id AND a."code" ~ '^11[0-9]+$'),
    'Bank - Meezan Company PKR (PKR)', 'ASSET', true
  FROM missing m
  RETURNING "id", "organizationId"
)
INSERT INTO "BankAccount" ("id", "organizationId", "internalName", "bankName", "accountHolder", "country", "accountNumber", "iban",
  "currency", "accountType", "isDefault", "active", "verified", "ledgerAccountId", "createdAt", "updatedAt")
SELECT 'c' || substr(md5(random()::text || clock_timestamp()::text), 1, 24), l."organizationId", 'Meezan Company PKR', 'Meezan Bank',
  'Hifi Marketing and Technologies', 'Pakistan', '08330112018534', 'PK39MEZN0008330112018534',
  'PKR', 'CURRENT', false, true, false, l."id", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM ledger l;

UPDATE "BankAccount" b SET "isDefault" = (b."accountNumber" = '08330112018534'), "updatedAt" = CURRENT_TIMESTAMP
WHERE b."currency" = 'PKR'
  AND b."organizationId" IN (SELECT c."organizationId" FROM "Client" c WHERE c."code" = 'C-0002')
  AND EXISTS (SELECT 1 FROM "BankAccount" x WHERE x."organizationId" = b."organizationId" AND x."accountNumber" = '08330112018534' AND x."active");

-- 2. HB Elan payment terms
UPDATE "Client" SET "paymentTermsDays" = 1 WHERE "code" = 'C-0002';

-- 3. HB Elan draft invoice
WITH c AS (
  SELECT cl."id", cl."organizationId" FROM "Client" cl WHERE cl."code" = 'C-0002'
  AND NOT EXISTS (SELECT 1 FROM "Invoice" i WHERE i."clientId" = cl."id" AND i."notes" LIKE 'Retainer 13 Dec 2026 - 12 Jan 2027%')
  LIMIT 1
), inv AS (
  INSERT INTO "Invoice" ("id", "organizationId", "clientId", "status", "currency", "subtotal", "taxRate", "taxAmount", "total",
    "notes", "templateKey", "createdById", "createdAt", "updatedAt")
  SELECT 'c' || substr(md5(random()::text || clock_timestamp()::text), 1, 24), c."organizationId", c."id", 'DRAFT', 'PKR',
    75000, 0, 0, 75000,
    'Retainer 13 Dec 2026 - 12 Jan 2027.', 'modern',
    (SELECT u."id" FROM "User" u WHERE u."organizationId" = c."organizationId" AND u."userType" = 'EMPLOYEE' AND u."active"
       AND u."name" ILIKE '%Asad%' ORDER BY u."createdAt" LIMIT 1),
    CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
  FROM c
  RETURNING "id"
)
INSERT INTO "InvoiceLine" ("id", "invoiceId", "description", "quantity", "unitPrice", "amount")
SELECT 'c' || substr(md5(random()::text || clock_timestamp()::text), 1, 24), inv."id",
  'Monthly Marketing Retainer, 13 Dec 2026 - 12 Jan 2027: social media, ads and Shopify store management (PK and Iraq)',
  1, 75000, 75000
FROM inv;
