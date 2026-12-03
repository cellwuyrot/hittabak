import test from "node:test";
import assert from "node:assert/strict";
import {
  findUniqueCategoryBySlug,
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
  for (const page of ["0", "-1", "abc", "1.5"]) {
    assert.deepEqual(getCatalogSeoPolicy("/catalog/sticks", { page }), {
      canonicalPath: null,
      noindex: true,
    });
  }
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