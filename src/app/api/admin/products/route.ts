import { authorizeAdmin, adminDenied } from "@/lib/adminAuthorization";
import { prisma } from "@/lib/prisma";
import { slugify } from "@/lib/slugify";
import { classificationFromPath, getCategoryPathNodes, loadAllCategories, productCategoryError } from "@/lib/catalogCategories";

const PRODUCT_TEXT_FIELDS = [
  "description", "image", "image2", "image3", "image4", "brand", "color", "productType", "country",
  "barcode", "code", "expirationDate", "tags", "metaTitle", "metaDescription", "seoH1", "flavorProfile",
  "strength", "productFormat", "compatibility", "searchQueries", "imageAlt", "availabilityText", "slug",
] as const;

function hasInvalidProductTextFields(body: Record<string, unknown>): boolean {
  return PRODUCT_TEXT_FIELDS.some((field) =>
    body[field] !== undefined && body[field] !== null && typeof body[field] !== "string",
  );
}

function parseOptionalNumber(value: unknown): number | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  const parsed = Number(String(value).replace(/\s/g, "").replace(/,/g, "."));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

function cleanSlug(value: unknown, fallbackName: string): string {
  const supplied = typeof value === "string" ? value.trim().toLowerCase() : "";
  const slug = (supplied || slugify(fallbackName)).replace(/[^a-z0-9-]+/g, "-").replace(/-{2,}/g, "-").replace(/^-|-$/g, "");
  return slug || slugify(fallbackName);
}

async function uniqueSlug(base: string, ignoreId?: string): Promise<string> {
  let candidate = base;
  let counter = 2;
  while (true) {
    const existing = await prisma.product.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!existing || existing.id === ignoreId) return candidate;
    candidate = `${base}-${counter++}`;
  }
}

async function saveSlugRedirect(oldSlug: string, newSlug: string): Promise<void> {
  if (!oldSlug || !newSlug || oldSlug === newSlug) return;
  await prisma.productSlugRedirect.updateMany({ where: { newSlug: oldSlug }, data: { newSlug } });
  await prisma.productSlugRedirect.upsert({
    where: { oldSlug },
    update: { newSlug },
    create: { oldSlug, newSlug },
  });
}

export async function GET(request: Request) {
  const auth = await authorizeAdmin(request, "content:read");
  if (!auth.ok) return adminDenied(auth);

  const products = await prisma.product.findMany({
    orderBy: { createdAt: "desc" },
    include: { category: true },
  });
  return Response.json(products);
}

export async function POST(request: Request) {
  const auth = await authorizeAdmin(request, "content:write");
  if (!auth.ok) return adminDenied(auth);

  const body = await request.json();
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "Некорректные данные товара" }, { status: 400 });
  }
  if (hasInvalidProductTextFields(body) || (body.isFeatured !== undefined && typeof body.isFeatured !== "boolean")) {
    return Response.json({ error: "Проверьте текстовые поля и признак рекомендуемого товара" }, { status: 400 });
  }

  const normalizedName = typeof body.name === "string" ? body.name.trim() : "";
  const parsedPrice = parseOptionalNumber(body.price);
  const parsedOldPrice = parseOptionalNumber(body.oldPrice);
  const parsedStock = Number(body.inStock ?? 0);
  const parsedPackSize = parseOptionalNumber(body.packSize);
  const parsedWeight = parseOptionalNumber(body.weight);
  const parsedVolume = parseOptionalNumber(body.volume);

  if (!normalizedName || typeof body.categoryId !== "string" || !body.categoryId) {
    return Response.json({ error: "Название и категория обязательны" }, { status: 400 });
  }
  if (parsedPrice === undefined || parsedPrice === null || parsedPrice <= 0 || parsedOldPrice === undefined || !Number.isSafeInteger(parsedStock) || parsedStock < 0 ||
    (parsedPackSize !== null && (parsedPackSize === undefined || !Number.isSafeInteger(parsedPackSize) || parsedPackSize < 1)) ||
    parsedWeight === undefined || parsedVolume === undefined) {
    return Response.json({ error: "Проверьте цену, остаток, количество в упаковке, вес и объём" }, { status: 400 });
  }
  const categories = await loadAllCategories();
  const categoryPath = getCategoryPathNodes(body.categoryId, categories);
  const categoryError = productCategoryError(categoryPath, categories);
  if (categoryError) return Response.json({ error: categoryError }, { status: 400 });
  const derived = classificationFromPath(categoryPath);
  const baseSlug = cleanSlug(body.slug, normalizedName);
  const slug = await uniqueSlug(baseSlug);

  const product = await prisma.product.create({
    data: {
      name: normalizedName,
      slug,
      description: typeof body.description === "string" ? body.description : "",
      price: parsedPrice,
      oldPrice: parsedOldPrice,
      image: typeof body.image === "string" ? body.image : "",
      image2: typeof body.image2 === "string" ? body.image2 : "",
      image3: typeof body.image3 === "string" ? body.image3 : "",
      image4: typeof body.image4 === "string" ? body.image4 : "",
      inStock: parsedStock,
      packSize: parsedPackSize,
      weight: parsedWeight,
      volume: parsedVolume,
      expirationDate: typeof body.expirationDate === "string" ? body.expirationDate : "",
      brand: derived.brand || (typeof body.brand === "string" && body.brand.trim()) || "",
      color: (typeof body.color === "string" && body.color.trim()) || derived.color || "",
      productType: derived.productType || (typeof body.productType === "string" && body.productType.trim()) || "",
      country: typeof body.country === "string" ? body.country : "",
      barcode: typeof body.barcode === "string" ? body.barcode : "",
      code: typeof body.code === "string" ? body.code : "",
      isFeatured: !!body.isFeatured,
      categoryId: body.categoryId,
      tags: typeof body.tags === "string" ? body.tags : "",
      metaTitle: typeof body.metaTitle === "string" ? body.metaTitle : "",
      metaDescription: typeof body.metaDescription === "string" ? body.metaDescription : "",
      seoH1: typeof body.seoH1 === "string" ? body.seoH1 : "",
      flavorProfile: typeof body.flavorProfile === "string" ? body.flavorProfile : "",
      strength: typeof body.strength === "string" ? body.strength : "",
      productFormat: typeof body.productFormat === "string" ? body.productFormat : "",
      compatibility: typeof body.compatibility === "string" ? body.compatibility : "",
      searchQueries: typeof body.searchQueries === "string" ? body.searchQueries : "",
      imageAlt: typeof body.imageAlt === "string" ? body.imageAlt : "",
      availabilityText: typeof body.availabilityText === "string" ? body.availabilityText : "",
    },
  });
  return Response.json(product, { status: 201 });
}

export async function PUT(request: Request) {
  const auth = await authorizeAdmin(request, "content:write");
  if (!auth.ok) return adminDenied(auth);

  const body = await request.json();
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "Некорректные данные товара" }, { status: 400 });
  }

  if (body.bulkStock !== undefined) {
    const bulkStock = Number(body.bulkStock);
    if (!Number.isSafeInteger(bulkStock) || bulkStock < 0) return Response.json({ error: "Остаток должен быть целым неотрицательным числом" }, { status: 400 });
    const result = await prisma.product.updateMany({ data: { inStock: bulkStock } });
    return Response.json({ success: true, updated: result.count });
  }

  if (body.ids && body.categoryId) {
    if (!Array.isArray(body.ids) || body.ids.some((id: unknown) => typeof id !== "string") || typeof body.categoryId !== "string") {
      return Response.json({ error: "Некорректный список товаров или категория" }, { status: 400 });
    }
    const categories = await loadAllCategories();
    const path = getCategoryPathNodes(body.categoryId, categories);
    const error = productCategoryError(path, categories);
    if (error) return Response.json({ error }, { status: 400 });
    const derived = classificationFromPath(path);
    const result = await prisma.product.updateMany({
      where: { id: { in: body.ids } },
      data: { categoryId: body.categoryId, ...(derived.productType ? { productType: derived.productType, brand: derived.brand } : {}) },
    });
    return Response.json({ success: true, updated: result.count });
  }

  if (hasInvalidProductTextFields(body) || (body.isFeatured !== undefined && typeof body.isFeatured !== "boolean")) {
    return Response.json({ error: "Проверьте текстовые поля и признак рекомендуемого товара" }, { status: 400 });
  }
  const normalizedName = typeof body.name === "string" ? body.name.trim() : "";
  const parsedPrice = parseOptionalNumber(body.price);
  const parsedOldPrice = parseOptionalNumber(body.oldPrice);
  const parsedStock = Number(body.inStock ?? 0);
  const parsedPackSize = parseOptionalNumber(body.packSize);
  const parsedWeight = parseOptionalNumber(body.weight);
  const parsedVolume = parseOptionalNumber(body.volume);

  if (!body.id || !normalizedName || typeof body.categoryId !== "string" || !body.categoryId) {
    return Response.json({ error: "Обязательные поля не заполнены" }, { status: 400 });
  }
  if (parsedPrice === undefined || parsedPrice === null || parsedPrice <= 0 || parsedOldPrice === undefined || !Number.isSafeInteger(parsedStock) || parsedStock < 0 ||
    (parsedPackSize !== null && (parsedPackSize === undefined || !Number.isSafeInteger(parsedPackSize) || parsedPackSize < 1)) ||
    parsedWeight === undefined || parsedVolume === undefined) {
    return Response.json({ error: "Проверьте цену, остаток, количество в упаковке, вес и объём" }, { status: 400 });
  }

  const categories = await loadAllCategories();
  const categoryPath = getCategoryPathNodes(body.categoryId, categories);
  const categoryError = productCategoryError(categoryPath, categories);
  if (categoryError) return Response.json({ error: categoryError }, { status: 400 });
  const derived = classificationFromPath(categoryPath);
  const oldProduct = await prisma.product.findUnique({ where: { id: body.id }, select: { id: true, slug: true } });
  if (!oldProduct) return Response.json({ error: "Товар не найден" }, { status: 404 });
  const baseSlug = cleanSlug(body.slug || oldProduct.slug, normalizedName);
  const slug = await uniqueSlug(baseSlug, oldProduct.id);

  const product = await prisma.product.update({
    where: { id: body.id },
    data: {
      name: normalizedName,
      slug,
      description: typeof body.description === "string" ? body.description : "",
      price: parsedPrice,
      oldPrice: parsedOldPrice,
      image: typeof body.image === "string" ? body.image : "",
      image2: typeof body.image2 === "string" ? body.image2 : "",
      image3: typeof body.image3 === "string" ? body.image3 : "",
      image4: typeof body.image4 === "string" ? body.image4 : "",
      inStock: parsedStock,
      packSize: parsedPackSize,
      weight: parsedWeight,
      volume: parsedVolume,
      expirationDate: typeof body.expirationDate === "string" ? body.expirationDate : "",
      brand: derived.brand || (typeof body.brand === "string" && body.brand.trim()) || "",
      color: (typeof body.color === "string" && body.color.trim()) || derived.color || "",
      productType: derived.productType || (typeof body.productType === "string" && body.productType.trim()) || "",
      country: typeof body.country === "string" ? body.country : "",
      barcode: typeof body.barcode === "string" ? body.barcode : "",
      code: typeof body.code === "string" ? body.code : "",
      isFeatured: !!body.isFeatured,
      categoryId: body.categoryId,
      tags: typeof body.tags === "string" ? body.tags : "",
      metaTitle: typeof body.metaTitle === "string" ? body.metaTitle : "",
      metaDescription: typeof body.metaDescription === "string" ? body.metaDescription : "",
      seoH1: typeof body.seoH1 === "string" ? body.seoH1 : "",
      flavorProfile: typeof body.flavorProfile === "string" ? body.flavorProfile : "",
      strength: typeof body.strength === "string" ? body.strength : "",
      productFormat: typeof body.productFormat === "string" ? body.productFormat : "",
      compatibility: typeof body.compatibility === "string" ? body.compatibility : "",
      searchQueries: typeof body.searchQueries === "string" ? body.searchQueries : "",
      imageAlt: typeof body.imageAlt === "string" ? body.imageAlt : "",
      availabilityText: typeof body.availabilityText === "string" ? body.availabilityText : "",
    },
  });
  await saveSlugRedirect(oldProduct.slug, slug);
  return Response.json(product);
}

export async function DELETE(request: Request) {
  const auth = await authorizeAdmin(request, "content:delete");
  if (!auth.ok) return adminDenied(auth);

  const body = await request.json();
  const { id, ids } = body as { id?: string; ids?: string[] };
  if (ids && ids.length > 0) {
    const result = await prisma.product.deleteMany({ where: { id: { in: ids } } });
    return Response.json({ success: true, deleted: result.count });
  }
  if (!id) return Response.json({ error: "ID обязателен" }, { status: 400 });
  await prisma.product.delete({ where: { id } });
  return Response.json({ success: true, deleted: 1 });
}
