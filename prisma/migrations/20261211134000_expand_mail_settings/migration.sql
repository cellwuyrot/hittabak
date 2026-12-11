-- Expand the outgoing mail editor while keeping existing auto-reply settings intact.
ALTER TABLE "MailSettings" ADD COLUMN "fontFamily" TEXT NOT NULL DEFAULT 'Arial, Helvetica, sans-serif';
ALTER TABLE "MailSettings" ADD COLUMN "fontSize" INTEGER NOT NULL DEFAULT 15;
ALTER TABLE "MailSettings" ADD COLUMN "storeName" TEXT NOT NULL DEFAULT 'hittabak';
ALTER TABLE "MailSettings" ADD COLUMN "emailSubject" TEXT NOT NULL DEFAULT 'Ваш заказ завершён — спасибо за покупку!';
ALTER TABLE "MailSettings" ADD COLUMN "emailHeading" TEXT NOT NULL DEFAULT 'Спасибо за покупку!';
ALTER TABLE "MailSettings" ADD COLUMN "emailIntro" TEXT NOT NULL DEFAULT 'Ваш заказ завершён. Спасибо, что выбрали hittabak!';
ALTER TABLE "MailSettings" ADD COLUMN "emailSignature" TEXT NOT NULL DEFAULT 'С уважением,';
ALTER TABLE "MailSettings" ADD COLUMN "attachmentsJson" TEXT NOT NULL DEFAULT '[]';
