-- One-off emails sent from a shared mailbox by the in-process runner (src/lib/queued-mail.ts).
CREATE TABLE "QueuedEmail" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "mailboxId" TEXT NOT NULL,
    "toAddress" TEXT NOT NULL,
    "fromName" TEXT,
    "subject" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "notifyAddress" TEXT,
    "dedupeKey" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sendAfter" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QueuedEmail_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "QueuedEmail_dedupeKey_key" ON "QueuedEmail"("dedupeKey");
CREATE INDEX "QueuedEmail_status_sendAfter_idx" ON "QueuedEmail"("status", "sendAfter");

-- Data: Asad, 2026-12-27, asked for a lead's demo invitation (28 Dec 2026, 9:00 AM PKT) to be sent from hello@ "through code",
-- signed by Shagufta Munir. The recipient, the internal notice address and the text are base64 here so they are not
-- readable in the repository; they are decoded on the server. The runner sends it once and tells the notice address.
-- Skipped when the hello@ mailbox does not exist or already sent this subject to this address. Safe to re-run.
DO $$
DECLARE
  v_org  text;
  v_mb   text;
  v_to   text := convert_from(decode('em95YXZlbnR1cmUxNUBnbWFpbC5jb20=', 'base64'), 'UTF8');
  v_note text := convert_from(decode('YXNhZHJlYWxlc3RhdGV3YWxhQGdtYWlsLmNvbQ==', 'base64'), 'UTF8');
  v_subj text := convert_from(decode('WW91ciBDdXN0b20gRVJQIGRlbW8gZm9yIFpveWEgVmVudHVyZSBSZWFsIEVzdGF0ZTogMjggRGVjZW1iZXIsIDk6MDAgQU0gUGFraXN0YW4gdGltZQ==', 'base64'), 'UTF8');
  v_text text := convert_from(decode('RGVhciBNci4gTmFlZW0sCgpJIGhvcGUgeW91IGFyZSBkb2luZyB3ZWxsLgoKWW91ciBkZW1vIG9mIHRoZSBDdXN0b20gRVJQIGZvciBab3lhIFZlbnR1cmUgUmVhbCBFc3RhdGUgYW5kIHlvdXIgcmVhbCBlc3RhdGUgYnVzaW5lc3MgaW4gQ2FuYWRhIGlzIHNjaGVkdWxlZC4gSXQgaXMgYSBmdWxsLWZsZWRnZWQgRVJQIHN5c3RlbSwgZGVzaWduZWQgdG8gbWFuYWdlIHlvdXIgd2hvbGUgYnVzaW5lc3MgaW4gb25lIHBsYWNlLgoKVGltZTogTW9uZGF5LCAyOCBEZWNlbWJlciAyMDI2LCA5OjAwIEFNIFBha2lzdGFuIHRpbWUKSW4gRHViYWk6IE1vbmRheSwgMjggRGVjZW1iZXIsIDg6MDAgQU0KSW4gVG9yb250bzogU3VuZGF5LCAyNyBEZWNlbWJlciwgMTE6MDAgUE0KR29vZ2xlIE1lZXQ6IGh0dHBzOi8vbWVldC5nb29nbGUuY29tL3Nyei1jZG52LXZxYwoKRHVyaW5nIHRoZSBkZW1vLCB3ZSB3aWxsIHdhbGsgeW91IHRocm91Z2ggdGhlIHN5c3RlbSBhbmQgZGlzY3VzcyBob3cgaXQgY2FuIGJlIHRhaWxvcmVkIHRvIHRoZSB3YXkgeW91ciB0ZWFtIHdvcmtzLiBJZiB0aGVyZSBhcmUgcGFydGljdWxhciBhcmVhcyB5b3Ugd291bGQgbGlrZSB1cyB0byBmb2N1cyBvbiwgcGxlYXNlIHJlcGx5IGFuZCBsZXQgdXMga25vdyBiZWZvcmVoYW5kLgoKSWYgdGhpcyB0aW1lIGRvZXMgbm90IHN1aXQgeW91LCB0ZWxsIHVzIHdoYXQgd29ya3MgYmV0dGVyIGFuZCB3ZSB3aWxsIHJlc2NoZWR1bGUuCgpXZSBsb29rIGZvcndhcmQgdG8gc3BlYWtpbmcgd2l0aCB5b3UuCgpCZXN0IHJlZ2FyZHMsClNoYWd1ZnRhIE11bmlyCkhpZmkgTWFya2V0aW5nIGFuZCBUZWNobm9sb2dpZXMK', 'base64'), 'UTF8');
  v_id   text := 'c' || substr(md5(random()::text || clock_timestamp()::text), 1, 24);
BEGIN
  SELECT m."id", m."organizationId" INTO v_mb, v_org FROM "Mailbox" m WHERE lower(m."address") = 'hello@hifimarketing.co' AND m."active" LIMIT 1;
  IF v_mb IS NULL THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM "MailMessage" mm WHERE mm."mailboxId" = v_mb AND mm."direction" = 'OUT' AND mm."status" = 'SENT'
             AND mm."subject" = v_subj AND (v_to = ANY(mm."toAddresses") OR lower(v_to) = ANY(mm."toAddresses"))) THEN RETURN; END IF;

  INSERT INTO "QueuedEmail" ("id", "organizationId", "mailboxId", "toAddress", "fromName", "subject", "text", "notifyAddress", "dedupeKey", "updatedAt")
  VALUES (v_id, v_org, v_mb, v_to, 'Shagufta Munir', v_subj, v_text, v_note, 'demo-invite-2026-12-28-01', CURRENT_TIMESTAMP)
  ON CONFLICT ("dedupeKey") DO NOTHING;

  IF FOUND THEN
    INSERT INTO "AuditLog" ("id", "organizationId", "actorId", "action", "entity", "entityId", "before", "after", "createdAt")
    VALUES ('c' || substr(md5(random()::text || clock_timestamp()::text), 1, 24), v_org, NULL, 'mail.queued', 'QueuedEmail', v_id,
            NULL, jsonb_build_object('mailbox', 'hello@hifimarketing.co', 'via', 'data migration 2026-12-27'), CURRENT_TIMESTAMP);
  END IF;
END $$;
