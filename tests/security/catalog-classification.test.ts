import test from "node:test";
import assert from "node:assert/strict";
import { classificationFromPath, findCatalogRoot, getCategoryHref, getCategoryPathNodes, getDescendantIds, productCategoryError, type CategoryNode } from "../../src/lib/catalogCategories";

const cat = (id: string, name: string, parentId: string | null = null): CategoryNode => ({ id, slug: id, name, parentId, icon: "", order: 0 });
const nodes = [
  cat("legacy", "Устройства"),
  cat("nagrevateli-tabaka", "Устройства"),
  cat("iqos", "IQOS", "nagrevateli-tabaka"),
  cat("iqos-iluma", "IQOS Iluma", "iqos"),
  cat("color", "Чёрный", "iqos-iluma"),
  cat("stiki-dlya-nagrevatelej", "Стики"),
  cat("stiki-terea", "Стики NEXE", "stiki-dlya-nagrevatelej"),
  cat("nexe-plus", "NEXE Plus", "stiki-terea"),
  cat("stiki-dlya-nagreva-tabaka", "Стики для нагрева табака"),
];

test("canonical category root is selected before legacy name matches", () => {
  assert.equal(findCatalogRoot(nodes, "device")?.id, "nagrevateli-tabaka");
  assert.deepEqual(getDescendantIds("iqos", nodes), ["iqos", "iqos-iluma", "color"]);
  assert.equal(getCategoryHref("iqos-iluma", nodes), "/catalog/nagrevateli-tabaka/iqos/iqos-iluma");
});
test("classification is derived from the canonical branch", () => {
  assert.deepEqual(classificationFromPath(getCategoryPathNodes("color", nodes)), {
    productType: "device", brand: "IQOS", model: "IQOS Iluma", color: "Чёрный",
  });
  assert.equal(classificationFromPath(getCategoryPathNodes("nexe-plus", nodes)).brand, "NEXE Plus");
});
test("product assignment rejects canonical roots, brand-only device nodes and retired aliases", () => {
  for (const id of ["nagrevateli-tabaka", "iqos", "stiki-dlya-nagreva-tabaka", "missing"]) {
    assert.ok(productCategoryError(getCategoryPathNodes(id, nodes), nodes));
  }
  assert.equal(productCategoryError(getCategoryPathNodes("iqos-iluma", nodes), nodes), null);
  assert.equal(productCategoryError(getCategoryPathNodes("nexe-plus", nodes), nodes), null);
});
