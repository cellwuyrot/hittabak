import { sanitizeRichText } from "@/lib/sanitizeRichText";
import { slugify } from "@/lib/slugify";

export interface NewsHeading {
  id: string;
  title: string;
  level: 2 | 3;
}

function decodeBasicEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

export function prepareNewsArticle(content: string): { html: string; headings: NewsHeading[] } {
  const sanitized = sanitizeRichText(content);
  const headings: NewsHeading[] = [];
  const usedIds = new Set<string>();

  const html = sanitized.replace(/<(h2|h3)>([\s\S]*?)<\/\1>/gi, (_match, tag: string, inner: string) => {
    const title = decodeBasicEntities(inner.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
    if (!title) return `<${tag}></${tag}>`;

    const base = slugify(title) || `section-${headings.length + 1}`;
    let id = base;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${base}-${suffix}`;
      suffix++;
    }
    usedIds.add(id);
    headings.push({ id, title, level: tag.toLowerCase() === "h3" ? 3 : 2 });
    return `<${tag} id="${id}">${inner}</${tag}>`;
  });

  return { html, headings };
}