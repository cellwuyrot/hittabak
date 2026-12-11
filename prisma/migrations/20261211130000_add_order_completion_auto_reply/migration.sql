-- Store auto-reply preferences separately from general site settings.
-- IF NOT EXISTS also supports deployments where prisma db push already created the table.
CREATE TABLE IF NOT EXISTS "MailSettings" (
  "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
  "autoReplyOnOrderCompletion" BOOLEAN NOT NULL DEFAULT true
);
