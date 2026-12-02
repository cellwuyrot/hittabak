-- Additive editorial workflow for AI-assisted news.
-- Existing records are preserved; already-published items receive a publication date.
ALTER TABLE "News" ADD COLUMN "workflowStatus" TEXT NOT NULL DEFAULT 'draft';
ALTER TABLE "News" ADD COLUMN "scheduledAt" DATETIME;
ALTER TABLE "News" ADD COLUMN "publishedAt" DATETIME;
ALTER TABLE "News" ADD COLUMN "seoTitle" TEXT NOT NULL DEFAULT '';
ALTER TABLE "News" ADD COLUMN "metaDescription" TEXT NOT NULL DEFAULT '';
ALTER TABLE "News" ADD COLUMN "scenario" TEXT NOT NULL DEFAULT '';
ALTER TABLE "News" ADD COLUMN "sourceUrls" TEXT NOT NULL DEFAULT '';
ALTER TABLE "News" ADD COLUMN "automationKey" TEXT;

UPDATE "News"
SET "workflowStatus" = CASE WHEN "published" = 1 THEN 'published' ELSE 'draft' END;

UPDATE "News"
SET "publishedAt" = "createdAt"
WHERE "published" = 1 AND "publishedAt" IS NULL;

CREATE UNIQUE INDEX "News_automationKey_key" ON "News"("automationKey");
CREATE INDEX "News_published_publishedAt_idx" ON "News"("published", "publishedAt");
CREATE INDEX "News_workflowStatus_scheduledAt_idx" ON "News"("workflowStatus", "scheduledAt");