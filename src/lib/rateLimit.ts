import { prisma } from "@/lib/prisma";

type RateLimitRow = { count: number };
let requestsSinceCleanup = 0;

/**
 * Persistent, atomic fixed-window rate limit. All app workers that share the
 * same SQLite database see the same bucket, and limits survive process restarts.
 */
export async function takeRateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  if (!key || !Number.isInteger(limit) || limit < 1 || !Number.isFinite(windowMs) || windowMs < 1) {
    throw new Error("Invalid rate-limit configuration");
  }

  const now = new Date();
  const nextResetAt = new Date(now.getTime() + windowMs);
  const rows = await prisma.$queryRaw<RateLimitRow[]>`
    INSERT INTO "RateLimitBucket" ("id", "count", "resetAt")
    VALUES (${key}, 1, ${nextResetAt})
    ON CONFLICT("id") DO UPDATE SET
      "count" = CASE WHEN "resetAt" <= ${now} THEN 1 ELSE "count" + 1 END,
      "resetAt" = CASE WHEN "resetAt" <= ${now} THEN ${nextResetAt} ELSE "resetAt" END
    RETURNING "count"
  `;

  requestsSinceCleanup += 1;
  if (requestsSinceCleanup >= 200) {
    requestsSinceCleanup = 0;
    await prisma.rateLimitBucket.deleteMany({ where: { resetAt: { lt: new Date(now.getTime() - 24 * 60 * 60_000) } } });
  }

  return (rows[0]?.count ?? limit + 1) <= limit;
}

export function clientIp(request: Request): string {
  return request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

export async function resetRateLimitsForTests(): Promise<void> {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("resetRateLimitsForTests is available only in the isolated test environment");
  }
  requestsSinceCleanup = 0;
  await prisma.rateLimitBucket.deleteMany();
}
