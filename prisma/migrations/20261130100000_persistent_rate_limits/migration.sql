-- Rate limits are shared by all app workers that use this SQLite database.
-- IF NOT EXISTS also supports databases that had already received the schema
-- through `prisma db push` before migration history was deployed.
CREATE TABLE IF NOT EXISTS "RateLimitBucket" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "count" INTEGER NOT NULL DEFAULT 0,
  "resetAt" DATETIME NOT NULL
);
CREATE INDEX IF NOT EXISTS "RateLimitBucket_resetAt_idx" ON "RateLimitBucket"("resetAt");
