import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCategorySitemapEntries,
  deduplicateSitemapEntries,
} from "../../src/lib/sitemapUrls";
import type { CategoryNode } from "../../src/lib/catalogCategories";
import { slugify } from "../../src/lib/slugify";

const categories: CategoryNode[] = [
  { id: "devices", name: "Устройства", slug: "devices", icon: "", order: 0, parentId: null },
  { id: "glo", name: "Glo", slug: "glo", icon: "", order: 0, parentId: "devices" },
  { id: "hyper", name: "Hyper", slug: "hyper", icon: "", order: 0, parentId: "glo" },
];

test("category sitemap paths include every ancestor", () => {
  const entries = buildCategorySitemapEntries("https://hittabak.ru/", categories, new Set());

  assert.deepEqual(entries.map((entry) => entry.url), [
    "https://hittabak.ru/catalog/devices",
    "https://hittabak.ru/catalog/devices/glo",
    "https://hittabak.ru/catalog/devices/glo/hyper",
  ]);
});

test("sitemap omits only legacy categories that actually redirect", () => {
  const legacyCategories: CategoryNode[] = [
    { id: "legacy", name: "Старые устройства", slug: "sistemy-nagrevaniya-tabaka", icon: "", order: 0, parentId: null },
    { id: "child", name: "Подкатегория", slug: "child", icon: "", order: 0, parentId: "legacy" },
    { id: "target", name: "Glo Prime", slug: "glo-prime", icon: "", order: 0, parentId: "glo" },
  ];
  const baseUrl = "https://hittabak.ru";
  const legacyUrl = `${baseUrl}/catalog/sistemy-nagrevaniya-tabaka`;
  const allCategories = [...categories, ...legacyCategories];
  const urls = (nodes: CategoryNode[], productCategoryIds: string[]) =>
    buildCategorySitemapEntries(baseUrl, nodes, new Set(productCategoryIds)).map((entry) => entry.url);

  assert.ok(!urls(allCategories, []).includes(legacyUrl));
  assert.ok(urls(allCategories, ["child"]).includes(legacyUrl));
  assert.ok(urls(allCategories.filter((category) => category.id !== "target"), []).includes(legacyUrl));
});

test("generated slugs omit soft and hard signs", () => {
  assert.equal(slugify("Жемчужная ночь"), "zhemchuzhnaya-noch");
  assert.equal(slugify("Объём"), "obyom");
});

test("sitemap consolidates the no-color child only when it has the same products as its parent", () => {
  const child = { id: "plain", name: "Без цвета", slug: "bez-cveta-12", icon: "", order: 0, parentId: "hyper" };
  const sibling = { ...child, id: "blue", name: "Синий", slug: "sinij" };
  const childUrl = "https://hittabak.ru/catalog/devices/glo/hyper/bez-cveta-12";
  const urls = (nodes: CategoryNode[], productCategoryIds: string[]) =>
    buildCategorySitemapEntries("https://hittabak.ru", nodes, new Set(productCategoryIds)).map((entry) => entry.url);

  assert.ok(!urls([...categories, child], [child.id]).includes(childUrl));
  assert.ok(urls([...categories, child], [child.id, "hyper"]).includes(childUrl));
  assert.ok(urls([...categories, child, sibling], [child.id, sibling.id]).includes(childUrl));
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
