-- Create the inquiry table before the October 2026 follow-up migrations add
-- admin notes and checkout preferences. The model existed in db-push based
-- deployments, but its original CREATE TABLE migration was missing from the
-- committed migration history.
CREATE TABLE IF NOT EXISTS "Inquiry" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "items" TEXT NOT NULL DEFAULT '[]',
  "comment" TEXT NOT NULL DEFAULT '',
  "address" TEXT NOT NULL DEFAULT '',
  "total" INTEGER NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'new',
  "emailVerified" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
