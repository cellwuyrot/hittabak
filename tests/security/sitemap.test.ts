import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCategorySitemapEntries,
  deduplicateSitemapEntries,
} from "../../src/lib/sitemapUrls";
import type { CategoryNode } from "../../src/lib/catalogCategories";

const categories: CategoryNode[] = [
  { id: "devices", name: "Устройства", slug: "devices", icon: "", order: 0, parentId: null },
  { id: "glo", name: "Glo", slug: "glo", icon: "", order: 0, parentId: "devices" },
  { id: "hyper", name: "Hyper", slug: "hyper", icon: "", order: 0, parentId: "glo" },
];

test("category sitemap paths include every ancestor", () => {
  const entries = buildCategorySitemapEntries("https://hittabak.ru/", categories);

  assert.deepEqual(entries.map((entry) => entry.url), [
    "https://hittabak.ru/catalog/devices",
    "https://hittabak.ru/catalog/devices/glo",
    "https://hittabak.ru/catalog/devices/glo/hyper",
  ]);
});

test("sitemap entries are unique by canonical URL", () => {
  const categoryEntry = {
    url: "https://hittabak.ru/catalog/devices",
    changeFrequency: "daily" as const,
  };
  const entries = deduplicateSitemapEntries([
    categoryEntry,
    { url: "https://hittabak.ru/news" },
    categoryEntry,
  ]);

  assert.deepEqual(entries.map((entry) => entry.url), [
    "https://hittabak.ru/catalog/devices",
    "https://hittabak.ru/news",
  ]);
});