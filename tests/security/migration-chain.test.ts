import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

test("the complete committed migration chain applies to a clean SQLite database", () => {
  const migrationsRoot = path.join(process.cwd(), "prisma/migrations");
  const migrations = readdirSync(migrationsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({
      name: entry.name,
      file: path.join(migrationsRoot, entry.name, "migration.sql"),
    }))
    .filter((entry) => {
      try {
        readFileSync(entry.file);
        return true;
      } catch {
        return false;
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  assert.ok(migrations.length > 0, "No SQL migrations were discovered");

  const db = new Database(":memory:");
  try {
    db.pragma("foreign_keys = ON");
    for (const migration of migrations) {
      assert.doesNotThrow(
        () => db.exec(readFileSync(migration.file, "utf8")),
        `Migration ${migration.name} must apply cleanly`,
      );
    }

    const inquiryColumns = new Set(
      (db.pragma('table_info("Inquiry")') as Array<{ name: string }>).map((column) => column.name),
    );
    for (const column of [
      "id", "name", "email", "phone", "items", "comment", "address", "total",
      "status", "emailVerified", "createdAt", "adminNote", "preferredContact", "deliveryMethod",
    ]) {
      assert.ok(inquiryColumns.has(column), `Inquiry.${column} is missing after migrations`);
    }

    const mailSettingsColumns = new Set(
      (db.pragma('table_info("MailSettings")') as Array<{ name: string }>).map((column) => column.name),
    );
    for (const column of [
      "autoReplyOnOrderCompletion", "fontFamily", "fontSize", "storeName", "emailSubject",
      "emailHeading", "emailIntro", "emailSignature", "attachmentsJson",
    ]) {
      assert.ok(mailSettingsColumns.has(column), `MailSettings.${column} is missing after migrations`);
    }
    db.prepare('INSERT INTO "MailSettings" ("id") VALUES (?)').run("default");
    const mailDefaults = db.prepare('SELECT * FROM "MailSettings" WHERE "id" = ?').get("default") as Record<string, unknown>;
    assert.equal(mailDefaults.autoReplyOnOrderCompletion, 1);
    assert.equal(mailDefaults.fontFamily, "Arial, Helvetica, sans-serif");
    assert.equal(mailDefaults.fontSize, 15);
    assert.equal(mailDefaults.storeName, "hittabak");
    assert.equal(mailDefaults.attachmentsJson, "[]");

    assert.equal(db.prepare("PRAGMA integrity_check").pluck().get(), "ok");
  } finally {
    db.close();
  }
});

test("Inquiry migration preserves a table created by the legacy db-push deployment", () => {
  const migrationsRoot = path.join(process.cwd(), "prisma/migrations");
  const createInquiry = readFileSync(
    path.join(migrationsRoot, "20261001120000_create_inquiry_table/migration.sql"),
    "utf8",
  );
  const addAdminNote = readFileSync(
    path.join(migrationsRoot, "20261002143000_add_inquiry_admin_note/migration.sql"),
    "utf8",
  );
  const addCheckoutFields = readFileSync(
    path.join(migrationsRoot, "20261003120000_add_inquiry_contact_and_delivery/migration.sql"),
    "utf8",
  );

  const db = new Database(":memory:");
  try {
    db.exec(`CREATE TABLE "Inquiry" (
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
    )`);
    db.prepare(`INSERT INTO "Inquiry" ("id", "name", "email", "phone", "total") VALUES (?, ?, ?, ?, ?)`)
      .run("legacy-inquiry", "Покупатель", "buyer@example.test", "+70000000000", 1500);

    db.exec(createInquiry);
    db.exec(addAdminNote);
    db.exec(addCheckoutFields);

    const inquiry = db.prepare(`SELECT * FROM "Inquiry" WHERE "id" = ?`).get("legacy-inquiry") as {
      name: string;
      email: string;
      total: number;
      adminNote: string;
      preferredContact: string;
      deliveryMethod: string;
    };
    assert.equal(inquiry.name, "Покупатель");
    assert.equal(inquiry.email, "buyer@example.test");
    assert.equal(inquiry.total, 1500);
    assert.equal(inquiry.adminNote, "");
    assert.equal(inquiry.preferredContact, "phone");
    assert.equal(inquiry.deliveryMethod, "cdek");
  } finally {
    db.close();
  }
});
