-- Received mail: a warning for the reader when the sender may be fake (additive, nullable)
ALTER TABLE "MailMessage" ADD COLUMN "senderWarning" TEXT;
ALTER TABLE "MailMessage" ADD COLUMN "senderCheckedAt" TIMESTAMP(3);
