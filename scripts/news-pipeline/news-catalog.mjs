function imageUrl(value) {
  if (typeof value === "string") return value.trim();
  if (!value || typeof value !== "object") return "";
  for (const key of ["url", "src", "originalUrl", "original_url"]) {
    if (typeof value[key] === "string" && value[key].trim()) return value[key].trim();
  }
  return "";
}

function productCardImage(product) {
  const imageKeys = [
    "cardImage", "card_image", "image", "imageUrl", "image_url",
    "thumbnail", "thumbnailUrl", "thumbnail_url", "coverImage",
    "cover_image", "mainImage", "main_image", "picture", "photo", "photoUrl",
  ];
  for (const key of imageKeys) {
    const image = imageUrl(product?.[key]);
    if (image) return image;
  }
  for (const container of [product?.card, product?.media, product?.images, product?.photos]) {
    const values = Array.isArray(container) ? container : [container];
    for (const value of values) {
      const image = imageUrl(value?.image ?? value);
      if (image) return image;
    }
  }
  return "";
}

export function resolveProductCardImage(product, internalLinks) {
  const directImage = productCardImage(product);
  if (directImage) return directImage;

  const name = String(product?.name || "").toLocaleLowerCase("ru")
    .replace(/ё/g, "е").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
  const slug = String(product?.slug || "").trim().replace(/^\/+|\/+$/g, "").toLocaleLowerCase("ru");
  const links = (Array.isArray(internalLinks) ? internalLinks : [])
    .filter((link) => imageUrl(link?.image))
    .map((link) => {
      let pathname = "";
      try {
        pathname = new URL(link.href, "https://local.invalid").pathname
          .replace(/\/+$/g, "").toLocaleLowerCase("ru");
      } catch {
        pathname = String(link.href || "").replace(/\/+$/g, "").toLocaleLowerCase("ru");
      }
      const segments = pathname.split("/").filter(Boolean);
      const slugMatch = Boolean(slug && (
        pathname === `/${slug}` || pathname.endsWith(`/${slug}`) || segments.includes(slug)
      ));
      const label = String(link.label || "").toLocaleLowerCase("ru")
        .replace(/ё/g, "е").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
      return { image: imageUrl(link.image), slugMatch, nameMatch: Boolean(name && label === name) };
    });

  for (const matches of [
    links.filter((link) => link.slugMatch),
    links.filter((link) => link.nameMatch),
  ]) {
    const images = [...new Set(matches.map((link) => link.image))];
    if (images.length === 1) return images[0];
  }
  return "";
}
