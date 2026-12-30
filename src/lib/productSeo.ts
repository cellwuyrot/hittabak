type ProductTitleDetails = {
  name: string;
  seoH1: string;
  color: string;
  country: string;
};

export const DEFAULT_PRODUCT_TITLE_SUFFIX = " — купить в hittabak";

function comparable(text: string) {
  return text.toLocaleLowerCase("ru-RU").replaceAll("ё", "е").replace(/\s+/g, " ").trim();
}

function heading(product: ProductTitleDetails) {
  return product.seoH1.trim() || product.name.trim();
}

export function getDistinctProductTitle(
  original: string,
  product: ProductTitleDetails,
  otherProducts: ProductTitleDetails[],
) {
  if (!otherProducts.length) return original;

  const productHeading = heading(product);
  if (otherProducts.every((other) => comparable(heading(other)) !== comparable(productHeading))) {
    return `${productHeading} — hittabak`;
  }

  const normalizedTitle = comparable(original);
  const detail = (["color", "country"] as const).find((field) => {
    const value = comparable(product[field]);
    return value && value !== "без цвета" && !normalizedTitle.includes(value) &&
      otherProducts.every((other) => comparable(other[field]) !== value);
  });
  return detail ? `${productHeading} (${product[detail].trim()}) — hittabak` : original;
}
