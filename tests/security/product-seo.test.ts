import test from "node:test";
import assert from "node:assert/strict";
import { getDistinctProductTitle } from "../../src/lib/productSeo";

const original = "Модель — купить в hittabak";
const product = { name: "Модель", seoH1: "", color: "чёрный", country: "" };

test("a matching title uses the unique heading already displayed on the product page", () => {
  const polish = { ...product, seoH1: "Модель (Польша)" };
  const russian = { ...product, seoH1: "Модель (Россия)" };
  assert.equal(getDistinctProductTitle(original, polish, [russian]), "Модель (Польша) — hittabak");
});

test("a shared heading is disambiguated by the actual variant color", () => {
  const blue = { ...product, color: "синий" };
  assert.equal(getDistinctProductTitle(original, product, [blue]), "Модель (чёрный) — hittabak");
});

test("a title without a verified distinguishing value is preserved", () => {
  assert.equal(getDistinctProductTitle(original, product, []), original);
  assert.equal(getDistinctProductTitle(original, product, [{ ...product, color: "черный" }]), original);
  assert.equal(getDistinctProductTitle(original, { ...product, color: "Без цвета" }, [product]), original);
});
