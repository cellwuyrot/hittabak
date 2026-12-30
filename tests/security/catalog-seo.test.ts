import test from "node:test";
import assert from "node:assert/strict";
import {
  findUniqueCategoryBySlug,
  getCatalogMetadata,
  getCatalogPageNumber,
  getLegacyCategoryRedirectPath,
  getCatalogSeoPolicy,
} from "../../src/lib/catalogSeo";

const categories = [
  { id: "root", name: "Стики", slug: "sticks", icon: "", order: 0, parentId: null },
  { id: "brand", name: "Marlboro", slug: "marlboro", icon: "", order: 0, parentId: "root" },
  { id: "marlboro-category", name: "Marlboro для IQOS", slug: "marlboro-iqos", icon: "", order: 0, parentId: "brand" },
];

test("paginated catalog pages use their own canonical URL", () => {
  assert.deepEqual(getCatalogSeoPolicy("/catalog/sticks", { page: "3" }), {
    canonicalPath: "/catalog/sticks?page=3",
    noindex: false,
  });
});

test("default sort does not create a duplicate pagination URL", () => {
  assert.deepEqual(getCatalogSeoPolicy("/catalog/sticks", { page: "2", sort: "popular" }), {
    canonicalPath: "/catalog/sticks?page=2",
    noindex: false,
  });
});

test("non-default sorting with pagination keeps the base category canonical", () => {
  assert.deepEqual(getCatalogSeoPolicy("/catalog/sticks", { page: "5", sort: "price_asc" }), {
    canonicalPath: "/catalog/sticks",
    noindex: false,
  });
});

test("sorting variants keep the canonical category URL", () => {
  assert.deepEqual(getCatalogSeoPolicy("/catalog/sticks", { sort: "price_asc" }), {
    canonicalPath: "/catalog/sticks",
    noindex: false,
  });
  assert.deepEqual(getCatalogSeoPolicy("/catalog/sticks", { sort: "name", page: "4" }), {
    canonicalPath: "/catalog/sticks",
    noindex: false,
  });
});

test("search and faceted URLs are excluded from indexing", () => {
  for (const params of [
    { brands: "TEREA", page: "2" },
    { search: "{search_term_string}" },
    { colors: "blue", types: "stick" },
  ]) {
    assert.deepEqual(getCatalogSeoPolicy("/catalog/sticks", params), {
      canonicalPath: null,
      noindex: true,
    });
  }
});

test("tracking parameters do not change pagination canonical", () => {
  assert.deepEqual(getCatalogSeoPolicy("/catalog/sticks", {
    page: "2",
    utm_source: "newsletter",
    gclid: "test",
  }), {
    canonicalPath: "/catalog/sticks?page=2",
    noindex: false,
  });
});

test("invalid page values are noindex and have no canonical", () => {
  for (const page of ["", "0", "-1", "abc", "1.5", "2x", "2e1", "9007199254740992"]) {
    assert.deepEqual(getCatalogSeoPolicy("/catalog/sticks", { page }), {
      canonicalPath: null,
      noindex: true,
    });
  }
});

test("catalog metadata uses the same page number as the product grid", () => {
  const metadata = { title: "Каталог", openGraph: { description: "Описание" } };
  const page = getCatalogMetadata(metadata, "/catalog", { page: "4" });
  assert.equal(getCatalogPageNumber("4"), 4);
  assert.equal(page.title, "Каталог — страница 4");
  assert.deepEqual(page.alternates, { canonical: "/catalog?page=4" });
  assert.deepEqual(page.openGraph, {
    title: "Каталог — страница 4", url: "/catalog?page=4", description: "Описание",
  });

  const filtered = getCatalogMetadata(metadata, "/catalog", { search: "запрос", page: "2" });
  assert.equal(filtered.alternates, null);
  assert.deepEqual(filtered.robots, { index: false, follow: true });
  assert.equal(filtered.title, "Каталог");
});

test("legacy category fallback resolves only a unique final slug", () => {
  assert.equal(findUniqueCategoryBySlug("marlboro-iqos", categories)?.id, "marlboro-category");
  assert.equal(findUniqueCategoryBySlug("missing", categories), null);
  assert.equal(findUniqueCategoryBySlug(undefined, categories), null);
});

test("legacy category fallback does not guess when slugs are ambiguous", () => {
  const ambiguous = [
    ...categories,
    { id: "duplicate", name: "Другой Marlboro", slug: "marlboro-iqos", icon: "", order: 1, parentId: null },
  ];
  assert.equal(findUniqueCategoryBySlug("marlboro-iqos", ambiguous), null);
});

test("legacy category redirects preserve plain pagination only", () => {
  assert.equal(getLegacyCategoryRedirectPath("/catalog/sticks/terea", { page: "3" }), "/catalog/sticks/terea?page=3");
  assert.equal(getLegacyCategoryRedirectPath("/catalog/sticks/terea", { page: "3", sort: "popular" }), "/catalog/sticks/terea?page=3");
  assert.equal(getLegacyCategoryRedirectPath("/catalog/sticks/terea", { page: "3", sort: "price_asc" }), "/catalog/sticks/terea");
  assert.equal(getLegacyCategoryRedirectPath("/catalog/sticks/terea", { brands: "Terea" }), "/catalog/sticks/terea");
});
