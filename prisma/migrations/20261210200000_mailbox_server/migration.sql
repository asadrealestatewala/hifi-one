-- Staff mailboxes on the company mail server (Mailcow). Additive only.
ALTER TABLE "Mailbox" ADD COLUMN "serverStatus" TEXT;
ALTER TABLE "Mailbox" ADD COLUMN "serverError" TEXT;
ALTER TABLE "Mailbox" ADD COLUMN "serverSyncedAt" TIMESTAMP(3);
