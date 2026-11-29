import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const sellerMigration = readFileSync(
  path.join(process.cwd(), "prisma/migrations/20261130090000_seller_profile_settings/migration.sql"),
  "utf8",
);
const rateLimitMigration = readFileSync(
  path.join(process.cwd(), "prisma/migrations/20261130100000_persistent_rate_limits/migration.sql"),
  "utf8",
);

test("seller and rate-limit migrations preserve existing settings and can be re-applied", () => {
  const db = new Database(":memory:");
  try {
    // Represents an installation that already has the legacy settings table.
    db.exec(`CREATE TABLE "SiteSettings" (
      "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
      "disableUserEmailVerification" BOOLEAN NOT NULL DEFAULT false,
      "disableCheckoutEmailVerification" BOOLEAN NOT NULL DEFAULT false
    )`);
    db.prepare(`INSERT INTO "SiteSettings" ("id", "disableUserEmailVerification") VALUES (?, ?)`)
      .run("default", 1);

    db.exec(sellerMigration);
    db.exec(rateLimitMigration);
    db.exec(sellerMigration);
    db.exec(rateLimitMigration);

    const setting = db.prepare(`SELECT * FROM "SiteSettings" WHERE "id" = ?`).get("default") as {
      disableUserEmailVerification: number;
    };
    assert.equal(setting.disableUserEmailVerification, 1);

    const sellerColumns = db.prepare(`PRAGMA table_info("SellerProfile")`).all() as { name: string }[];
    const sellerColumnNames = new Set(sellerColumns.map((column) => column.name));
    for (const column of [
      "sellerName", "operatorName", "sellerInn", "sellerOgrn", "sellerKpp",
      "sellerLegalAddress", "sellerPostalAddress", "sellerEmail", "sellerPhone",
      "sellerSupportEmail", "sellerSupportPhone", "sellerWorkingHours",
    ]) {
      assert.ok(sellerColumnNames.has(column), `Missing SellerProfile column ${column}`);
    }

    const indexes = db.prepare(`PRAGMA index_list("RateLimitBucket")`).all() as { name: string }[];
    assert.ok(indexes.some((index) => index.name === "RateLimitBucket_resetAt_idx"));
  } finally {
    db.close();
  }
});


test("migrations create all required settings tables on an empty database", () => {
  const db = new Database(":memory:");
  try {
    db.exec(sellerMigration);
    db.exec(rateLimitMigration);
    const tables = new Set((db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((table) => table.name));
    assert.ok(tables.has("SiteSettings"));
    assert.ok(tables.has("SellerProfile"));
    assert.ok(tables.has("RateLimitBucket"));
    db.exec(sellerMigration);
    db.exec(rateLimitMigration);
  } finally {
    db.close();
  }
});
