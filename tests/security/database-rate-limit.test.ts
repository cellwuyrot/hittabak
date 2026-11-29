import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/prisma";
import { resetRateLimitsForTests, takeRateLimit } from "../../src/lib/rateLimit";

test("rate limits are atomic and stored in the isolated database", async () => {
  await resetRateLimitsForTests();
  const key = `rate-limit-test:${Date.now()}`;
  assert.equal(await takeRateLimit(key, 2, 60_000), true);
  assert.equal(await takeRateLimit(key, 2, 60_000), true);
  assert.equal(await takeRateLimit(key, 2, 60_000), false);
  const bucket = await prisma.rateLimitBucket.findUniqueOrThrow({ where: { id: key } });
  assert.equal(bucket.count, 3);
  assert.ok(bucket.resetAt.getTime() > Date.now());
  await resetRateLimitsForTests();
});
