import test from "node:test";
import assert from "node:assert/strict";
import { buildCategoryTreeWithCounts, flattenCategoryTree } from "../../src/lib/categoryTree";

const categories = [
  { id: "devices", name: "Устройства", slug: "devices", parentId: null, order: 0 },
  { id: "glo", name: "Glo", slug: "glo", parentId: "devices", order: 1 },
  { id: "hyper", name: "Hyper", slug: "hyper", parentId: "glo", order: 1 },
  { id: "blue", name: "Blue", slug: "blue", parentId: "hyper", order: 1 },
  { id: "sticks", name: "Стики", slug: "sticks", parentId: null, order: 2 },
  { id: "terea", name: "Terea", slug: "terea", parentId: "sticks", order: 1 },
];

test("category counters include direct products and every descendant", () => {
  const tree = buildCategoryTreeWithCounts(categories, new Map([
    ["devices", 2], ["hyper", 3], ["blue", 4], ["terea", 7],
  ]));
  const flat = new Map(flattenCategoryTree(tree).map((category) => [category.id, category]));
  assert.equal(flat.get("devices")?.productCount, 9);
  assert.equal(flat.get("glo")?.productCount, 7);
  assert.equal(flat.get("hyper")?.productCount, 7);
  assert.equal(flat.get("blue")?.productCount, 4);
  assert.equal(flat.get("sticks")?.productCount, 7);
  assert.equal(flat.get("terea")?.productCount, 7);
});

test("category tree is sorted and flattened in parent-first order", () => {
  const tree = buildCategoryTreeWithCounts([
    categories[4], categories[5], categories[0], categories[2], categories[1], categories[3],
  ], new Map());
  assert.deepEqual(flattenCategoryTree(tree).map((category) => category.id), [
    "devices", "glo", "hyper", "blue", "sticks", "terea",
  ]);
});


test("malformed cyclic categories remain visible without recursion loops", () => {
  const cyclic = [
    { id: "cycle-a", name: "A", slug: "a", parentId: "cycle-b", order: 1 },
    { id: "cycle-b", name: "B", slug: "b", parentId: "cycle-c", order: 2 },
    { id: "cycle-c", name: "C", slug: "c", parentId: "cycle-a", order: 3 },
  ];
  const tree = buildCategoryTreeWithCounts(cyclic, new Map([["cycle-a", 1], ["cycle-b", 2], ["cycle-c", 3]]));
  const flat = flattenCategoryTree(tree);
  assert.equal(flat.length, 3);
  assert.deepEqual(new Set(flat.map((node) => node.id)), new Set(["cycle-a", "cycle-b", "cycle-c"]));
  assert.equal(tree.reduce((sum, node) => sum + node.productCount, 0), 6);
});
