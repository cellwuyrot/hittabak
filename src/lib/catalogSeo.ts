import type { Metadata } from "next";

export type CatalogSearchParams = Record<string, string | string[] | undefined>;

export type CategorySlugRecord = { id: string; slug: string };

export type CatalogSeoPolicy = {
  canonicalPath: string | null;
  noindex: boolean;
};

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function getCatalogPageNumber(value: CatalogSearchParams["page"]): number | null {
  const rawPage = firstValue(value);
  if (rawPage === undefined) return 1;
  const page = Number(rawPage);
  return /^\d+$/.test(rawPage) && Number.isSafeInteger(page) && page >= 1 ? page : null;
}

const TRACKING_PARAMETERS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "gclid",
  "yclid",
]);

/**
 * Pagination URLs represent distinct slices and therefore get self-canonical
 * URLs. Filters and searches are excluded from indexing, and sorting uses the
 * canonical URL of the unsorted category.
 */
export function getCatalogSeoPolicy(
  canonicalPath: string,
  searchParams: CatalogSearchParams,
): CatalogSeoPolicy {
  const page = getCatalogPageNumber(searchParams.page);

  if (page === null) {
    return { canonicalPath: null, noindex: true };
  }

  const hasNonDefaultSort = Boolean(
    firstValue(searchParams.sort) && firstValue(searchParams.sort) !== "popular",
  );
  const hasOtherContentParameters = Object.entries(searchParams).some(([key, rawValue]) => {
    const value = firstValue(rawValue)?.trim();
    if (!value || key === "page" || key === "sort" || TRACKING_PARAMETERS.has(key)) return false;
    return true;
  });

  // Sorting changes item order but not the category's underlying product set,
  // so retain the established canonical to the unsorted category. Filters and
  // searches create materially different result sets and are not indexable
  // landing pages unless explicitly curated as standalone categories.
  if (hasOtherContentParameters) {
    return { canonicalPath: null, noindex: true };
  }

  return {
    canonicalPath: page > 1 && !hasNonDefaultSort
      ? `${canonicalPath}?page=${page}`
      : canonicalPath,
    noindex: false,
  };
}

export function getCatalogMetadata(
  metadata: Metadata & { title: string },
  path: string,
  searchParams: CatalogSearchParams,
): Metadata {
  const { canonicalPath, noindex } = getCatalogSeoPolicy(path, searchParams);
  const page = getCatalogPageNumber(searchParams.page);
  const title = canonicalPath?.includes("?page=") ? `${metadata.title} — страница ${page}` : metadata.title;
  return {
    ...metadata,
    title,
    alternates: canonicalPath ? { canonical: canonicalPath } : null,
    robots: noindex ? { index: false, follow: true } : undefined,
    openGraph: { ...metadata.openGraph, title, url: canonicalPath ?? path },
  };
}

/**
 * Old category URLs sometimes omitted or retained an obsolete parent segment.
 * Redirect only when the final slug uniquely identifies an existing category.
 * Unknown or ambiguous slugs remain 404; never guess a destination.
 */
export function findUniqueCategoryBySlug(
  slug: string | undefined,
  categories: CategorySlugRecord[],
): CategorySlugRecord | null {
  if (!slug) return null;
  const matches = categories.filter((category) => category.slug === slug);
  return matches.length === 1 ? matches[0] : null;
}

/** Preserve a plain pagination position on a legacy category URL, but drop
 * sorting/filter parameters so the redirect lands on the clean indexable URL. */
export function getLegacyCategoryRedirectPath(
  canonicalPath: string,
  searchParams: CatalogSearchParams,
): string {
  const pageValue = firstValue(searchParams.page);
  const page = pageValue === undefined ? 1 : Number(pageValue);
  const onlyPaginationOrTracking = Object.entries(searchParams).every(([key, rawValue]) => {
    const value = firstValue(rawValue)?.trim();
    if (!value || TRACKING_PARAMETERS.has(key)) return true;
    if (key === "page") return true;
    return key === "sort" && value === "popular";
  });

  if (onlyPaginationOrTracking && Number.isInteger(page) && page > 1) {
    return `${canonicalPath}?page=${page}`;
  }

  return canonicalPath;
}
