import { timingSafeEqual } from "node:crypto";

export function hasNewsAutomationAccess(request: Request): boolean {
  const expected = process.env.NEWS_AUTOMATION_TOKEN?.trim() ?? "";
  const authorization = request.headers.get("authorization") ?? "";
  const supplied = authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? "";
  if (expected.length < 32 || !supplied) return false;

  const expectedBytes = Buffer.from(expected, "utf8");
  const suppliedBytes = Buffer.from(supplied, "utf8");
  return expectedBytes.length === suppliedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes);
}

export function parseNewsSourceUrls(value: unknown): string[] {
  const items = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? (() => {
          try {
            const parsed: unknown = JSON.parse(value);
            return Array.isArray(parsed) ? parsed : value.split(/\r?\n/);
          } catch {
            return value.split(/\r?\n/);
          }
        })()
      : [];

  const urls = items
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => {
      if (item.length > 2048) return false;
      try {
        const parsed = new URL(item);
        return parsed.protocol === "https:" && !parsed.username && !parsed.password;
      } catch {
        return false;
      }
    });

  return [...new Set(urls)].slice(0, 20);
}