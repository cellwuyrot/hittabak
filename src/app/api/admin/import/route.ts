import { authorizeAdmin, adminDenied } from "@/lib/adminAuthorization";
import { prisma } from "@/lib/prisma";
import { slugify } from "@/lib/slugify";
import * as XLSX from "xlsx";

/**
 * The importer accepts both the legacy catalog export and the December 2026 SEO
 * workbook.  A field is only overwritten when its column is present; blank
 * cells are ignored unless replaceEmptyFields is explicitly enabled.
 */
const HEADER_ALIASES: Record<string, string[]> = {
  section: ["раздел", "модель", "девайс", "device", "section"],
  categoryName: ["категория", "category"],
  name: ["название товара", "название", "наименование", "наименование товара", "товар", "name", "product", "название (исходное, как в каталоге)"],
  seoH1: ["h1", "h1 (заголовок страницы, отличается от title)", "заголовок h1"],
  metaTitle: ["seo title", "seo title (до 60-65 знаков, уникальный)", "seo заголовок", "meta title", "metatitle", "мета заголовок"],
  metaDescription: ["meta description", "meta description (130-160 знаков, уникальный)", "seo описание", "metadescription", "мета описание"],
  description: ["описание", "description", "описание товара", "описание товара (новое, уникальное, 400-700 знаков)"],
  country: ["страна", "country", "маркировка страна производства", "маркировка: страна производства"],
  flavorProfile: ["вкусовой профиль", "маркировка вкусовой профиль", "маркировка: вкусовой профиль"],
  strength: ["крепость", "маркировка крепость", "маркировка: крепость"],
  productFormat: ["формат", "маркировка формат", "маркировка: формат"],
  compatibility: ["совместимость", "compatibility"],
  color: ["цвет", "color"],
  price: ["цена", "цена ₽", "цена руб", "цена руб.", "price", "стоимость", "цена для текста карточки", "цена ₽ для текста карточки"],
  oldPrice: ["старая цена", "old price", "oldprice"],
  image: ["файл изображения", "изображение", "картинка", "фото", "image", "файл"],
  imageAlt: ["alt", "alt текст", "alt-текст главного изображения", "alt текст главного изображения", "alt-текст"],
  brand: ["бренд", "brand", "производитель"],
  barcode: ["штрихкод", "штрихкод заполнить", "barcode", "ean"],
  code: ["код артикул", "код/артикул", "код", "артикул", "code", "sku"],
  productType: ["тип вид", "тип/вид", "тип", "вид", "type", "producttype"],
  availabilityText: ["наличие текст для сниппета страницы", "наличие текст для сниппета", "availability text"],
  schemaInstructions: ["schema org что разметить json ld", "schema org json ld", "schema разметка"],
  inStock: ["в наличии", "instock", "in stock", "остаток", "в наличии шт"],
  packSize: ["кол-во в упаковке", "количество в упаковке", "упаковка", "packsize", "pack size"],
  weight: ["вес кг", "вес (кг)", "вес", "weight"],
  volume: ["объем м3", "объём м³", "объем", "объём", "volume"],
  expirationDate: ["годен до", "срок годности", "expiration"],
  tags: ["теги", "tags", "ключевые слова", "keywords", "теги ключевые слова тип бренд модель вкус страна транзакционные с опечатками"],
  searchQueries: ["поисковые запросы", "семантическое ядро", "поисковые запросы семантическое ядро через"],
  slug: ["slug", "url", "чпу", "slug url страницы чпу"],
};

function normalizeHeader(value: string): string {
  return value
    .toLowerCase()
    .replaceAll("ё", "е")
    .replace(/[–—]/g, "-")
    .replace(/[()\[\]{}:;,]/g, " ")
    .replace(/[^a-zа-я0-9₽³]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const NORMALIZED_ALIASES = Object.entries(HEADER_ALIASES).map(([field, aliases]) => [
  field,
  aliases.map(normalizeHeader),
] as const);

function fieldForHeader(header: string): string | undefined {
  const normalized = normalizeHeader(header);
  for (const [field, aliases] of NORMALIZED_ALIASES) {
    if (aliases.some((alias) => normalized === alias || (alias.length >= 5 && normalized.startsWith(`${alias} `)))) {
      return field;
    }
  }
  return undefined;
}

function autoDetectColumns(headers: string[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  const usedFields = new Set<string>();
  for (const header of headers) {
    const normalized = normalizeHeader(header);
    if (["n", "no", "номер"].includes(normalized) || normalized === "" || normalized === "№") continue;
    const field = fieldForHeader(header);
    if (field && !usedFields.has(field)) {
      mapping[header] = field;
      usedFields.add(field);
    }
  }
  return mapping;
}

function findHeaderRow(aoa: unknown[][]): number {
  let bestRow = 0;
  let bestScore = 0;
  for (let i = 0; i < Math.min(20, aoa.length); i++) {
    const row = aoa[i];
    if (!row) continue;
    const headers = row.filter((cell) => cell !== undefined && cell !== null && String(cell).trim() !== "");
    const recognized = headers.filter((cell) => fieldForHeader(String(cell)) !== undefined).length;
    const score = recognized * 10 + headers.length;
    if (recognized >= 2 && score > bestScore) {
      bestScore = score;
      bestRow = i;
    }
  }
  return bestRow;
}

function isBlank(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  const text = String(value).trim();
  return text === "" || text.toLowerCase() === "nan" || text.toLowerCase() === "null";
}

function asText(value: unknown): string {
  return isBlank(value) ? "" : String(value).trim();
}

function parseNumber(value: unknown): number | undefined {
  if (isBlank(value)) return undefined;
  const normalized = String(value)
    .replace(/\s/g, "")
    .replace(/[₽]/g, "")
    .replace(/,/g, ".")
    .replace(/[^0-9.\-]/g, "");
  if (!normalized || normalized === "." || normalized === "-") return undefined;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : undefined;
}

function normalizeIdentity(value: string): string {
  return value.toLowerCase().replaceAll("ё", "е").replace(/\s+/g, " ").trim();
}

function normalizeSlug(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "");
}

function inferPackSize(name: string): number | undefined {
  const match = name.match(/(?:блок|упаковк\w*)\s*[-–:]?\s*(\d+)\s*пач/i);
  return match ? Number(match[1]) : undefined;
}

interface ImportProduct {
  section?: string;
  categoryName?: string;
  name?: string;
  seoH1?: string;
  metaTitle?: string;
  metaDescription?: string;
  description?: string;
  country?: string;
  flavorProfile?: string;
  strength?: string;
  productFormat?: string;
  compatibility?: string;
  color?: string;
  price?: number | string;
  oldPrice?: number | string;
  image?: string;
  imageAlt?: string;
  brand?: string;
  barcode?: string;
  code?: string;
  productType?: string;
  inStock?: number | string;
  availabilityText?: string;
  schemaInstructions?: string;
  packSize?: number | string;
  weight?: number | string;
  volume?: number | string;
  expirationDate?: string;
  tags?: string;
  searchQueries?: string;
  slug?: string;
}

export const maxDuration = 60;

// PUT — parse CSV/XLS/XLSX and return an editable column-mapping preview.
export async function PUT(request: Request) {
  const auth = await authorizeAdmin(request, "data:import");
  if (!auth.ok) return adminDenied(auth);

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json({ error: "Файл слишком большой. Максимум ~10 МБ." }, { status: 413 });
  }
  const file = formData.get("file") as File | null;
  if (!file) return Response.json({ error: "Файл не выбран" }, { status: 400 });
  if (file.size > 10 * 1024 * 1024) return Response.json({ error: "Файл слишком большой. Максимум 10 МБ." }, { status: 413 });

  const fileName = file.name.toLowerCase();
  if (!fileName.endsWith(".csv") && !fileName.endsWith(".xlsx") && !fileName.endsWith(".xls")) {
    return Response.json({ error: "Поддерживаемые форматы: CSV, XLSX, XLS" }, { status: 400 });
  }

  try {
    const workbook = XLSX.read(Buffer.from(await file.arrayBuffer()), { type: "buffer" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet) return Response.json({ error: "В файле нет листа с данными" }, { status: 400 });
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });
    if (aoa.length < 2) return Response.json({ error: "Файл пуст или содержит слишком мало данных" }, { status: 400 });

    const headerRowIdx = findHeaderRow(aoa);
    const headerRow = aoa[headerRowIdx] || [];
    const columnIndexes: number[] = [];
    const headers: string[] = [];
    headerRow.forEach((cell, index) => {
      const header = cell === undefined || cell === null ? "" : String(cell).trim();
      if (header) {
        headers.push(header);
        columnIndexes.push(index);
      }
    });
    if (headers.length < 2) return Response.json({ error: "Не удалось определить заголовки колонок" }, { status: 400 });

    const autoMap = autoDetectColumns(headers);
    const nameHeader = Object.entries(autoMap).find(([, field]) => field === "name")?.[0];
    if (!nameHeader) {
      return Response.json({ error: "Не найдена колонка названия товара. Проверьте строку заголовков." }, { status: 400 });
    }

    const rows: Record<string, string>[] = [];
    for (let i = headerRowIdx + 1; i < aoa.length; i++) {
      const row = aoa[i] || [];
      if (row.every((cell) => isBlank(cell))) continue;
      const object: Record<string, string> = {};
      for (let j = 0; j < headers.length; j++) {
        const value = row[columnIndexes[j]];
        object[headers[j]] = isBlank(value) ? "" : String(value).trim();
      }
      if (!object[nameHeader]) continue;
      if (/^итого\b/i.test(object[nameHeader])) continue;
      rows.push(object);
    }

    if (rows.length === 0) return Response.json({ error: "Не найдено строк с названиями товаров" }, { status: 400 });
    return Response.json({
      headers,
      autoMap,
      sample: rows.slice(0, 3),
      rows,
      totalRows: rows.length,
      recognizedColumns: Object.values(autoMap).length,
      format: Object.values(autoMap).includes("seoH1") && Object.values(autoMap).includes("slug") ? "seo-catalog" : "legacy",
    });
  } catch (error) {
    console.error("Product import parse error:", error);
    return Response.json({ error: "Не удалось прочитать файл. Убедитесь, что это корректный CSV/XLS/XLSX." }, { status: 400 });
  }
}

function findCategoryId(
  categories: Array<{ id: string; name: string; parentId: string | null }>,
  categoryName: string,
  brand: string,
  productName: string,
): string | undefined {
  const requested = normalizeIdentity(categoryName);
  const brandKey = normalizeIdentity(brand);
  const productKey = normalizeIdentity(productName);
  const isGenericColor = ["без цвета", "не указан", "без категории"].includes(requested);

  if (requested && !isGenericColor) {
    const matches = categories.filter((category) => normalizeIdentity(category.name) === requested);
    if (matches.length === 1) return matches[0].id;
    if (matches.length > 1) {
      const brandMatch = matches.find((category) => {
        const parent = categories.find((item) => item.id === category.parentId);
        return parent && normalizeIdentity(parent.name).includes(brandKey);
      });
      return (brandMatch || matches[0]).id;
    }
  }

  if (brandKey) {
    const branded = categories.find((category) => {
      const name = normalizeIdentity(category.name);
      return name.includes(brandKey) && (name.includes("iqos iluma") || name.includes("стики"));
    });
    if (branded) return branded.id;
  }
  if (productKey.includes("terea")) {
    return categories.find((category) => normalizeIdentity(category.name) === "стики terea для iqos iluma")?.id;
  }
  return categories.find((category) => normalizeIdentity(category.name) === "стики для нагревателей")?.id;
}

// POST — merge/replace mapped columns. Identity is resolved before any fields
// are changed, so existing order/review/cart relations keep the same Product ID.
export async function POST(request: Request) {
  const auth = await authorizeAdmin(request, "data:import");
  if (!auth.ok) return adminDenied(auth);

  let body: { products?: ImportProduct[]; replaceEmptyFields?: boolean };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Некорректный JSON запроса" }, { status: 400 });
  }
  const products = Array.isArray(body.products) ? body.products : [];
  if (products.length === 0) return Response.json({ error: "Нет товаров для импорта" }, { status: 400 });
  if (products.length > 2000) return Response.json({ error: "За один импорт можно обработать не более 2 000 строк" }, { status: 413 });

  const replaceEmptyFields = body.replaceEmptyFields === true;
  const validRows = products.filter((row) => row && !isBlank(row.name));
  if (validRows.length === 0) return Response.json({ error: "Не найдено строк с названием товара" }, { status: 400 });

  const categories = await prisma.category.findMany({ select: { id: true, name: true, parentId: true, order: true } });
  const categoryByName = new Map(categories.map((category) => [normalizeIdentity(category.name), category.id]));
  let nextCategoryOrder = categories.length ? Math.max(...categories.map((category) => category.order)) + 1 : 0;
  const sections = [...new Set(validRows.map((row) => asText(row.section)).filter(Boolean))];
  for (const section of sections) {
    const key = normalizeIdentity(section);
    if (categoryByName.has(key)) continue;
    const created = await prisma.category.create({
      data: { name: section, slug: `${slugify(section)}-${Date.now().toString(36)}`, order: nextCategoryOrder++ },
    });
    categoryByName.set(key, created.id);
    categories.push({ ...created, order: created.order });
  }

  const existing = await prisma.product.findMany({
    select: {
      id: true, name: true, slug: true, color: true, country: true, brand: true,
      barcode: true, code: true, categoryId: true, price: true, oldPrice: true,
      image: true, description: true, inStock: true, packSize: true,
    },
  });
  const bySlug = new Map(existing.map((product) => [normalizeIdentity(product.slug), product.id]));
  const byBarcode = new Map(existing.filter((product) => product.barcode).map((product) => [normalizeIdentity(product.barcode), product.id]));
  const byCode = new Map(existing.filter((product) => product.code).map((product) => [normalizeIdentity(product.code), product.id]));
  const byName = new Map<string, string[]>();
  const existingById = new Map(existing.map((product) => [product.id, product]));
  for (const product of existing) {
    const key = normalizeIdentity(product.name);
    byName.set(key, [...(byName.get(key) || []), product.id]);
  }
  const slugOwners = new Map(existing.map((product) => [normalizeIdentity(product.slug), product.id]));

  let imported = 0;
  let updated = 0;
  let skipped = 0;
  const errors: string[] = [];
  const updatedIds: string[] = [];

  for (let index = 0; index < validRows.length; index++) {
    const row = validRows[index];
    const name = asText(row.name);
    const desiredSlug = normalizeSlug(asText(row.slug) || slugify(name)) || slugify(name);
    const barcode = asText(row.barcode);
    const code = asText(row.code);

    // Stable identifiers take priority. For legacy records without identifiers,
    // an exact source name is safer than an unrelated product that happens to
    // own the new SEO slug already.
    let existingId = barcode ? byBarcode.get(normalizeIdentity(barcode)) : undefined;
    if (!existingId && code) existingId = byCode.get(normalizeIdentity(code));
    const nameMatches = byName.get(normalizeIdentity(name)) || [];
    if (!existingId && nameMatches.length === 1) existingId = nameMatches[0];
    if (!existingId && nameMatches.length > 1) {
      const slugMatch = bySlug.get(normalizeIdentity(desiredSlug));
      if (slugMatch && nameMatches.includes(slugMatch)) existingId = slugMatch;
      if (!existingId) {
        const rowCountry = normalizeIdentity(asText(row.country));
        const countryMatch = nameMatches.find((id) => {
          const existingCountry = normalizeIdentity(existingById.get(id)?.country || "");
          return !!rowCountry && existingCountry === rowCountry;
        });
        if (countryMatch) existingId = countryMatch;
      }
      if (!existingId) {
        errors.push(`Строка ${index + 1}: найдено несколько старых товаров с названием «${name}», автоматическое обновление отменено.`);
        skipped++;
        continue;
      }
    }
    if (!existingId) existingId = bySlug.get(normalizeIdentity(desiredSlug));

    const oldProduct = existingId ? existingById.get(existingId) : undefined;
    const parsedPrice = parseNumber(row.price);
    if ((parsedPrice === undefined || parsedPrice <= 0) && !oldProduct) {
      errors.push(`Строка ${index + 1}: у нового товара «${name}» не указана цена.`);
      skipped++;
      continue;
    }
    if (parsedPrice !== undefined && parsedPrice <= 0) {
      errors.push(`Строка ${index + 1}: цена товара «${name}» не может быть отрицательной.`);
      skipped++;
      continue;
    }

    const targetCategoryName = asText(row.section) || asText(row.categoryName);
    const requestedCategoryId = targetCategoryName && normalizeIdentity(targetCategoryName) !== "без цвета"
      ? categoryByName.get(normalizeIdentity(targetCategoryName))
      : undefined;
    const categoryId = requestedCategoryId || oldProduct?.categoryId || findCategoryId(categories, targetCategoryName, asText(row.brand), name);
    if (!categoryId) {
      errors.push(`Строка ${index + 1}: не найдена категория для товара «${name}». Создайте категорию или укажите раздел.`);
      skipped++;
      continue;
    }

    const data: Record<string, unknown> = {
      categoryId,
      ...(parsedPrice !== undefined ? { price: parsedPrice } : {}),
      ...(row.inStock !== undefined && (!isBlank(row.inStock) || replaceEmptyFields)
        ? { inStock: Math.max(0, Math.trunc(parseNumber(row.inStock) ?? 0)) }
        : {}),
    };

    const textFields: Array<[keyof ImportProduct, string]> = [
      ["name", "name"], ["seoH1", "seoH1"], ["metaTitle", "metaTitle"], ["metaDescription", "metaDescription"],
      ["description", "description"], ["country", "country"], ["flavorProfile", "flavorProfile"], ["strength", "strength"],
      ["productFormat", "productFormat"], ["compatibility", "compatibility"], ["availabilityText", "availabilityText"],
      ["color", "color"], ["image", "image"], ["imageAlt", "imageAlt"], ["brand", "brand"],
      ["barcode", "barcode"], ["code", "code"], ["productType", "productType"],
      ["expirationDate", "expirationDate"], ["tags", "tags"], ["searchQueries", "searchQueries"],
    ];
    for (const [source, target] of textFields) {
      const value = row[source];
      if (value !== undefined && (!isBlank(value) || replaceEmptyFields)) {
        data[target] = asText(value);
      }
    }

    const requestedOldPrice = parseNumber(row.oldPrice);
    if (row.oldPrice !== undefined && (!isBlank(row.oldPrice) || replaceEmptyFields)) {
      data.oldPrice = requestedOldPrice ?? null;
    }
    for (const [source, target] of [["packSize", "packSize"], ["weight", "weight"], ["volume", "volume"]] as const) {
      const value = row[source];
      if (value !== undefined && (!isBlank(value) || replaceEmptyFields)) {
        data[target] = parseNumber(value) ?? null;
      }
    }
    if (row.packSize === undefined && !oldProduct) {
      const packSize = inferPackSize(name);
      if (packSize) data.packSize = packSize;
    }

    // Only the fields in the uploaded sheet are replaced. Empty cells preserve
    // existing values by default; the admin can opt into a complete replacement.
    let targetSlug = desiredSlug;
    const ownerId = slugOwners.get(normalizeIdentity(targetSlug));
    if (ownerId && ownerId !== existingId) {
      let suffix = 2;
      while (slugOwners.has(`${targetSlug}-${suffix}`)) suffix++;
      targetSlug = `${targetSlug}-${suffix}`;
    }
    data.slug = targetSlug;

    try {
      if (existingId) {
        // Every ID selected by the identity maps must still have a loaded record.
        // Guard it explicitly so strict TypeScript does not treat the merged
        // record as possibly undefined and so stale map entries fail safely.
        if (!oldProduct) {
          errors.push(`Строка ${index + 1}: найденный товар «${name}» отсутствует в текущем списке. Повторите импорт.`);
          skipped++;
          continue;
        }

        await prisma.product.update({ where: { id: existingId }, data });
        if (oldProduct.slug !== targetSlug) {
          await prisma.productSlugRedirect.updateMany({ where: { newSlug: oldProduct.slug }, data: { newSlug: targetSlug } });
          await prisma.productSlugRedirect.upsert({
            where: { oldSlug: oldProduct.slug },
            update: { newSlug: targetSlug },
            create: { oldSlug: oldProduct.slug, newSlug: targetSlug },
          });
          slugOwners.delete(normalizeIdentity(oldProduct.slug));
        }
        updated++;
        updatedIds.push(existingId);
        const updatedRecord = { ...oldProduct, ...data, id: existingId, slug: targetSlug } as NonNullable<typeof oldProduct>;
        existingById.set(existingId, updatedRecord);
        bySlug.set(normalizeIdentity(targetSlug), existingId);
        byName.set(normalizeIdentity(name), [...(byName.get(normalizeIdentity(name)) || []).filter((id) => id !== existingId), existingId]);
      } else {
        const created = await prisma.product.create({
          data: {
            name,
            slug: targetSlug,
            description: asText(row.description),
            price: parsedPrice ?? 0,
            oldPrice: requestedOldPrice ?? null,
            image: asText(row.image),
            imageAlt: asText(row.imageAlt),
            availabilityText: asText(row.availabilityText),
            inStock: Math.max(0, Math.trunc(parseNumber(row.inStock) ?? 0)),
            brand: asText(row.brand),
            color: asText(row.color),
            productType: asText(row.productType),
            country: asText(row.country),
            barcode,
            code,
            weight: parseNumber(row.weight) ?? null,
            volume: parseNumber(row.volume) ?? null,
            packSize: parseNumber(row.packSize) ?? inferPackSize(name) ?? null,
            expirationDate: asText(row.expirationDate),
            tags: asText(row.tags),
            metaTitle: asText(row.metaTitle),
            metaDescription: asText(row.metaDescription),
            seoH1: asText(row.seoH1),
            flavorProfile: asText(row.flavorProfile),
            strength: asText(row.strength),
            productFormat: asText(row.productFormat),
            compatibility: asText(row.compatibility),
            searchQueries: asText(row.searchQueries),
            categoryId,
          },
        });
        imported++;
        updatedIds.push(created.id);
        bySlug.set(normalizeIdentity(targetSlug), created.id);
        slugOwners.set(normalizeIdentity(targetSlug), created.id);
        existingById.set(created.id, created);
        byName.set(normalizeIdentity(name), [...(byName.get(normalizeIdentity(name)) || []), created.id]);
      }
      slugOwners.set(normalizeIdentity(targetSlug), existingId || updatedIds[updatedIds.length - 1]);
      if (barcode) byBarcode.set(normalizeIdentity(barcode), existingId || updatedIds[updatedIds.length - 1]);
      if (code) byCode.set(normalizeIdentity(code), existingId || updatedIds[updatedIds.length - 1]);
    } catch (error) {
      console.error(`Product import failed for ${name}:`, error);
      errors.push(`Строка ${index + 1}: не удалось сохранить «${name}». Проверьте slug и обязательные поля.`);
      skipped++;
    }
  }

  return Response.json({
    imported,
    updated,
    total: products.length,
    processed: imported + updated,
    skipped: skipped + (products.length - validRows.length),
    replaceEmptyFields,
    errors: errors.slice(0, 30),
  });
}
