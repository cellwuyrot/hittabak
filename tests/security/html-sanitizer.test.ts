import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeRichText } from "../../src/lib/sanitizeRichText";

test("rich text removes executable markup and unsafe link schemes", () => {
  const result = sanitizeRichText(
    '<p onclick="alert(1)">Текст<script>alert(2)</script><img src=x onerror="alert(3)"><a href="javascript:alert(4)">опасная</a><a href="https://example.test/path">ссылка</a></p>',
  );

  assert.match(result, /<p>Текст/);
  assert.doesNotMatch(result, /<script|<img|onclick|onerror|javascript:/i);
  assert.match(result, /<a>опасная<\/a>/);
  assert.match(result, /href="https:\/\/example\.test\/path"/);
});

test("encoded JavaScript protocols and malformed tags are not emitted", () => {
  const result = sanitizeRichText('<a href="java&#x73;cript&colon;alert(1)">x</a><svg onload="alert(1)"><script>x</script></svg><strong>safe');
  assert.doesNotMatch(result, /javascript:|<svg|<script|onload/i);
  assert.match(result, /<a>x<\/a>/);
  assert.match(result, /<strong>safe<\/strong>/);
});
