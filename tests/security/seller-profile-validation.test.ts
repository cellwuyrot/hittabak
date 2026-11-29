import test from "node:test";
import assert from "node:assert/strict";
import { emptySellerProfile, validateSellerProfile } from "../../src/lib/sellerProfileValidation";

test("seller profile accepts optional blank fields and normalizes whitespace", () => {
  const data = validateSellerProfile({ sellerName: "  ООО Пример  ", sellerEmail: " sales@example.ru " });
  assert.ok(data);
  assert.equal(data.sellerName, "ООО Пример");
  assert.equal(data.sellerEmail, "sales@example.ru");
  assert.equal(data.sellerInn, "");
  assert.deepEqual(emptySellerProfile(), Object.fromEntries(Object.keys(data).map((field) => [field, ""])));
});

test("seller profile rejects invalid identifiers and contact email formats", () => {
  assert.equal(validateSellerProfile({ sellerInn: "12345" }), null);
  assert.equal(validateSellerProfile({ sellerOgrn: "123456789012" }), null);
  assert.equal(validateSellerProfile({ sellerKpp: "12345678" }), null);
  assert.equal(validateSellerProfile({ sellerSupportEmail: "not-an-email" }), null);
});

test("seller profile rejects unexpected value types and overlong fields", () => {
  assert.equal(validateSellerProfile({ sellerName: 42 }), null);
  assert.equal(validateSellerProfile({ sellerLegalAddress: "x".repeat(1001) }), null);
  assert.equal(validateSellerProfile(null), null);
  assert.equal(validateSellerProfile([]), null);
});
