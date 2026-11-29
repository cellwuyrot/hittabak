import type { MetadataRoute } from "next";
import { getCategoryHref, type CategoryNode } from "./catalogCategories";

type SitemapEntry = MetadataRoute.Sitemap[number];

export function buildCategorySitemapEntries(
  baseUrl: string,
  categories: CategoryNode[],
): MetadataRoute.Sitemap {
  const origin = new URL(baseUrl).origin;

  return categories.map((category) => ({
    url: `${origin}${getCategoryHref(category.id, categories)}`,
    changeFrequency: "daily",
    priority: 0.8,
  }));
}

export function deduplicateSitemapEntries(
  entries: MetadataRoute.Sitemap,
): MetadataRoute.Sitemap {
  const byUrl = new Map<string, SitemapEntry>();

  for (const entry of entries) {
    if (!byUrl.has(entry.url)) byUrl.set(entry.url, entry);
  }

  return [...byUrl.values()];
}