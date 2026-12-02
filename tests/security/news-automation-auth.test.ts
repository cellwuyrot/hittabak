import test from "node:test";
import assert from "node:assert/strict";
import { hasNewsAutomationAccess, parseNewsSourceUrls } from "../../src/lib/newsAutomationAuth";

function request(token?: string) {
  return new Request("https://hittabak.ru/api/automation/news", {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}

test("news automation token is required and compared without accepting short secrets", () => {
  const previous = process.env.NEWS_AUTOMATION_TOKEN;
  try {
    delete process.env.NEWS_AUTOMATION_TOKEN;
    assert.equal(hasNewsAutomationAccess(request("any-token")), false);

    process.env.NEWS_AUTOMATION_TOKEN = "short";
    assert.equal(hasNewsAutomationAccess(request("short")), false);

    const token = "a".repeat(64);
    process.env.NEWS_AUTOMATION_TOKEN = token;
    assert.equal(hasNewsAutomationAccess(request(token)), true);
    assert.equal(hasNewsAutomationAccess(request(`${token}x`)), false);
  } finally {
    if (previous === undefined) delete process.env.NEWS_AUTOMATION_TOKEN;
    else process.env.NEWS_AUTOMATION_TOKEN = previous;
  }
});

test("source list accepts only unique HTTPS URLs", () => {
  assert.deepEqual(
    parseNewsSourceUrls([
      "https://example.com/guide",
      "https://example.com/guide",
      "http://example.com/insecure",
      "javascript:alert(1)",
      "https://user:pass@example.com/private",
    ]),
    ["https://example.com/guide"],
  );
});