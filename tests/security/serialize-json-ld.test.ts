import test from "node:test";
import assert from "node:assert/strict";
import { serializeJsonLd } from "../../src/lib/serializeJsonLd";

test("JSON-LD escapes script-breaking characters and remains valid JSON", () => {
  const unsafeValue = "</script><script>alert(1)</script>&  ";
  const serialized = serializeJsonLd({ name: unsafeValue });
  assert.doesNotMatch(serialized, /<|>|&|\u2028|\u2029/);
  assert.deepEqual(JSON.parse(serialized), { name: unsafeValue });
});
