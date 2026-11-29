import { authorizeAdmin, adminDenied } from "@/lib/adminAuthorization";
import { prisma } from "@/lib/prisma";
import { slugify } from "@/lib/slugify";
import { classificationFromPath, getCategoryPathNodes, loadAllCategories } from "@/lib/catalogCategories";

const PRODUCT_TEXT_FIELDS = [
  "description", "image", "image2", "image3", "image4", "brand", "color",
  "productType", "tags", "metaTitle", "metaDescription",
] as const;

function hasInvalidProductTextFields(body: Record<string, unknown>): boolean {
  return PRODUCT_TEXT_FIELDS.some((field) =>
    body[field] !== undefined && body[field] !== null && typeof body[field] !== "string",
  );
}

function parseOptionalPrice(value: unknown): number | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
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
  const { name, description, price, oldPrice, image, inStock, packSize, brand, color, productType, categoryId, isFeatured, tags, metaTitle, metaDescription } = body;
  const parsedOldPrice = parseOptionalPrice(oldPrice);
  if (parsedOldPrice === undefined) return Response.json({ error: "Старая цена должна быть неотрицательным числом" }, { status: 400 });
  const normalizedName = typeof name === "string" ? name.trim() : "";
  const parsedPrice = Number(price);
  const parsedStock = Number(inStock ?? 0);
  const parsedPackSize = packSize === "" || packSize === null || packSize === undefined ? null : Number(packSize);

  if (!normalizedName || !categoryId || typeof categoryId !== "string") {
    return Response.json({ error: "Название и категория обязательны" }, { status: 400 });
  }
  if (!Number.isFinite(parsedPrice) || parsedPrice <= 0 || !Number.isSafeInteger(parsedStock) || parsedStock < 0 || (parsedPackSize !== null && (!Number.isSafeInteger(parsedPackSize) || parsedPackSize < 1))) {
    return Response.json({ error: "Проверьте цену, остаток и количество в упаковке" }, { status: 400 });
  }
  const categoryPath = getCategoryPathNodes(categoryId, await loadAllCategories());
  if (categoryPath.length === 0) return Response.json({ error: "Категория не найдена" }, { status: 400 });

  let slug = slugify(normalizedName);
  const existing = await prisma.product.findFirst({ where: { slug } });
  if (existing) {
    let counter = 2;
    while (await prisma.product.findFirst({ where: { slug: `${slug}-${counter}` } })) {
      counter++;
    }
    slug = `${slug}-${counter}`;
  }
  const derived = classificationFromPath(categoryPath);
  const product = await prisma.product.create({
    data: {
      name: normalizedName, slug, description: typeof description === "string" ? description : "", price: parsedPrice,
      oldPrice: parsedOldPrice, image: typeof image === "string" ? image : "",
      inStock: parsedStock, packSize: parsedPackSize,
      brand: (typeof brand === "string" && brand.trim()) || derived.brand || "",
      color: (typeof color === "string" && color.trim()) || derived.color || "",
      productType: (typeof productType === "string" && productType.trim()) || derived.productType || "", categoryId, isFeatured: !!isFeatured,
      tags: tags || "", metaTitle: metaTitle || "", metaDescription: metaDescription || "",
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

  // Bulk stock update for all products
  if (body.bulkStock !== undefined) {
    const bulkStock = Number(body.bulkStock);
    if (!Number.isSafeInteger(bulkStock) || bulkStock < 0) {
      return Response.json({ error: "Остаток должен быть целым неотрицательным числом" }, { status: 400 });
    }
    const result = await prisma.product.updateMany({
      data: { inStock: bulkStock },
    });
    return Response.json({ success: true, updated: result.count });
  }

  // Bulk category assignment
  if (body.ids && body.categoryId) {
    if (!Array.isArray(body.ids) || body.ids.some((id: unknown) => typeof id !== "string") || typeof body.categoryId !== "string") {
      return Response.json({ error: "Некорректный список товаров или категория" }, { status: 400 });
    }
    const targetCategory = await prisma.category.findUnique({ where: { id: body.categoryId }, select: { id: true } });
    if (!targetCategory) return Response.json({ error: "Категория не найдена" }, { status: 400 });
    const result = await prisma.product.updateMany({
      where: { id: { in: body.ids } },
      data: { categoryId: body.categoryId },
    });
    return Response.json({ success: true, updated: result.count });
  }

  if (hasInvalidProductTextFields(body) || (body.isFeatured !== undefined && typeof body.isFeatured !== "boolean")) {
    return Response.json({ error: "Проверьте текстовые поля и признак рекомендуемого товара" }, { status: 400 });
  }
  const { id, name, description, price, oldPrice, image, image2, image3, image4, inStock, packSize, brand, color, productType, categoryId, isFeatured, tags, metaTitle, metaDescription } = body;
  const parsedOldPrice = parseOptionalPrice(oldPrice);
  if (parsedOldPrice === undefined) return Response.json({ error: "Старая цена должна быть неотрицательным числом" }, { status: 400 });
  const normalizedName = typeof name === "string" ? name.trim() : "";
  const parsedPrice = Number(price);
  const parsedStock = Number(inStock ?? 0);
  const parsedPackSize = packSize === "" || packSize === null || packSize === undefined ? null : Number(packSize);

  if (!id || !normalizedName || typeof categoryId !== "string" || !categoryId) {
    return Response.json({ error: "Обязательные поля не заполнены" }, { status: 400 });
  }
  if (!Number.isFinite(parsedPrice) || parsedPrice <= 0 || !Number.isSafeInteger(parsedStock) || parsedStock < 0 || (parsedPackSize !== null && (!Number.isSafeInteger(parsedPackSize) || parsedPackSize < 1))) {
    return Response.json({ error: "Проверьте цену, остаток и количество в упаковке" }, { status: 400 });
  }

  const categoryPath = getCategoryPathNodes(categoryId, await loadAllCategories());
  if (categoryPath.length === 0) return Response.json({ error: "Категория не найдена" }, { status: 400 });
  const derived = classificationFromPath(categoryPath);
  const product = await prisma.product.update({
    where: { id },
    data: {
      name: normalizedName, description: typeof description === "string" ? description : "", price: parsedPrice,
      oldPrice: parsedOldPrice, image: typeof image === "string" ? image : "",
      image2: typeof image2 === "string" ? image2 : "", image3: typeof image3 === "string" ? image3 : "", image4: typeof image4 === "string" ? image4 : "",
      inStock: parsedStock, packSize: parsedPackSize,
      brand: (typeof brand === "string" && brand.trim()) || derived.brand || "",
      color: (typeof color === "string" && color.trim()) || derived.color || "",
      productType: (typeof productType === "string" && productType.trim()) || derived.productType || "", categoryId, isFeatured: !!isFeatured,
      tags: tags || "", metaTitle: metaTitle || "", metaDescription: metaDescription || "",
    },
  });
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

  if (!id) {
    return Response.json({ error: "ID обязателен" }, { status: 400 });
  }

  await prisma.product.delete({ where: { id } });
  return Response.json({ success: true, deleted: 1 });
}
