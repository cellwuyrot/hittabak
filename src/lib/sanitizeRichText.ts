const ALLOWED_TAGS = new Set([
  "p", "br", "hr", "strong", "b", "em", "i", "u", "ul", "ol", "li",
  "h2", "h3", "h4", "blockquote", "a", "code", "pre",
]);
const VOID_TAGS = new Set(["br", "hr"]);
const ENTITY_REPLACEMENTS: Record<string, string> = {
  colon: ":",
  tab: "\t",
  newline: "\n",
  amp: "&",
  quot: '"',
  apos: "'",
};

function decodeUrlEntities(value: string): string {
  return value
    .replace(/&#x([\da-f]{1,6});?/gi, (_match, hex: string) => {
      const point = Number.parseInt(hex, 16);
      return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "";
    })
    .replace(/&#(\d{1,7});?/g, (_match, decimal: string) => {
      const point = Number.parseInt(decimal, 10);
      return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "";
    })
    .replace(/&([a-z]+);/gi, (match, entity: string) => ENTITY_REPLACEMENTS[entity.toLowerCase()] ?? match);
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function safeHref(rawHref: string): string | null {
  const decoded = decodeUrlEntities(rawHref).replace(/[\u0000-\u0020\u007f]+/g, "").trim();
  if (!decoded || decoded.includes("\\")) return null;

  if (decoded.startsWith("#")) return decoded;
  if (decoded.startsWith("/") && !decoded.startsWith("//")) return decoded;
  if (decoded.startsWith("./") || decoded.startsWith("../")) return decoded;

  try {
    const parsed = new URL(decoded);
    if (["http:", "https:", "mailto:", "tel:"].includes(parsed.protocol)) return parsed.href;
  } catch {
    return null;
  }
  return null;
}

/**
 * Server-side allowlist sanitizer for the small HTML subset used by editorial fields.
 * It intentionally removes every attribute except a validated link href.
 */
export function sanitizeRichText(input: string | null | undefined): string {
  if (!input) return "";

  const tokens = input.match(/<!--[\s\S]*?-->|<![^>]*>|<\/?[a-zA-Z][^>]*>|<|[^<]+/g) ?? [];
  const output: string[] = [];
  const stack: string[] = [];

  for (const token of tokens) {
    if (token.startsWith("<!--") || token.startsWith("<!")) continue;
    if (token === "<") {
      output.push("&lt;");
      continue;
    }

    if (!token.startsWith("<")) {
      output.push(token);
      continue;
    }

    const parsed = /^<\s*(\/?)\s*([a-z][a-z0-9:-]*)/i.exec(token);
    if (!parsed) continue;

    const isClosing = parsed[1] === "/";
    const tag = parsed[2].toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) continue;

    if (isClosing) {
      if (VOID_TAGS.has(tag)) continue;
      const index = stack.lastIndexOf(tag);
      if (index < 0) continue;
      for (let cursor = stack.length - 1; cursor >= index; cursor--) {
        output.push(`</${stack[cursor]}>`);
        stack.pop();
      }
      continue;
    }

    if (tag === "a") {
      const hrefMatch = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(token);
      const href = hrefMatch ? safeHref(hrefMatch[1] ?? hrefMatch[2] ?? hrefMatch[3] ?? "") : null;
      output.push(href ? `<a href="${escapeAttribute(href)}" rel="noopener noreferrer">` : "<a>");
    } else {
      output.push(`<${tag}>`);
    }

    if (!VOID_TAGS.has(tag)) {
      stack.push(tag);
      if (/\/\s*>$/.test(token)) {
        output.push(`</${tag}>`);
        stack.pop();
      }
    }
  }

  while (stack.length) output.push(`</${stack.pop()}>`);
  return output.join("");
}
