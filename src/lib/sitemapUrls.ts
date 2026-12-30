import type { MetadataRoute } from "next";
import { getCategoryHref, getDescendantIds, getLegacyCategoryTarget, getNoColorCategoryParent, type CategoryNode } from "./catalogCategories";

type SitemapEntry = MetadataRoute.Sitemap[number];

export function buildCategorySitemapEntries(
  baseUrl: string,
  categories: CategoryNode[],
  categoryIdsWithProducts: ReadonlySet<string>,
): MetadataRoute.Sitemap {
  const origin = new URL(baseUrl).origin;

  return categories
    .filter((category) => {
      const parent = getNoColorCategoryParent(category, categories);
      if (parent && !categoryIdsWithProducts.has(parent.id)) return false;
      return !getLegacyCategoryTarget(category, categories) ||
        getDescendantIds(category.id, categories).some((id) => categoryIdsWithProducts.has(id));
    })
    .map((category) => ({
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
