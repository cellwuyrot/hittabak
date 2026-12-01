import { authorizeAdmin, adminDenied } from "@/lib/adminAuthorization";
import { prisma } from "@/lib/prisma";
import * as XLSX from "xlsx";

export async function POST(request: Request) {
  const auth = await authorizeAdmin(request, "data:export");
  if (!auth.ok) return adminDenied(auth);

  const body = await request.json();
  const ids: string[] | undefined = body.ids;
  const filter: string | undefined = body.filter;

  let whereClause = {};
  if (filter === "no-tags") {
    whereClause = { OR: [{ tags: "" }, { tags: null }] };
  } else if (ids && ids.length > 0) {
    whereClause = { id: { in: ids } };
  } else {
    return Response.json({ error: "Не выбраны товары" }, { status: 400 });
  }

  const products = await prisma.product.findMany({
    where: whereClause,
    include: { category: true },
    orderBy: { name: "asc" },
  });
  if (products.length === 0) return Response.json({ error: "Товары не найдены" }, { status: 404 });

  // Export in the supplied December 2026 SEO workbook structure, so the file
  // can be edited and re-imported using the exact same column mapper.
  const rows = products.map((p, index) => ({
    "№": index + 1,
    "Название (исходное, как в каталоге)": p.name,
    "H1 (заголовок страницы, отличается от Title)": p.seoH1 || p.name,
    "SEO Title (до 60-65 знаков, уникальный)": p.metaTitle,
    "Meta description (130-160 знаков, уникальный)": p.metaDescription,
    "Описание товара (новое, уникальное, 400-700 знаков)": p.description,
    "Маркировка: Страна производства": p.country,
    "Маркировка: Вкусовой профиль": p.flavorProfile,
    "Маркировка: Крепость": p.strength,
    "Маркировка: Формат": p.productFormat,
    "Совместимость": p.compatibility,
    "Теги (ключевые слова: тип+бренд+модель+вкус+страна+транзакционные, с опечатками)": p.tags,
    "Поисковые запросы (семантическое ядро, через « | »)": p.searchQueries,
    "Schema.org: что разметить (JSON-LD)": "Формируется автоматически на странице: Product + Offer + BreadcrumbList; остаток и цена берутся из карточки товара.",
    "alt-текст главного изображения": p.imageAlt,
    "Slug (URL страницы, ЧПУ)": p.slug,
    "Наличие (текст для сниппета/страницы)": p.availabilityText || (p.inStock > 0 ? `В наличии: ${p.inStock} шт.` : "Сейчас нет в наличии — оформите предзаказ, привезём под заказ"),
    "Категория": p.category?.name || "",
    "Бренд": p.brand,
    "Цена (₽, для текста карточки)": p.price,
    "Старая цена": p.oldPrice ?? "",
    "В наличии, шт.": p.inStock,
    "Цвет": p.color,
    "Тип/Вид": p.productType,
    "Штрихкод (заполнить!)": p.barcode,
    "Код/Артикул (заполнить!)": p.code,
    "Вес (кг) (заполнить!)": p.weight ?? "",
    "Объём (м³) (заполнить!)": p.volume ?? "",
    "Изображение": p.image,
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet["!cols"] = [
    { wch: 5 }, { wch: 42 }, { wch: 42 }, { wch: 42 }, { wch: 55 }, { wch: 65 },
    { wch: 20 }, { wch: 25 }, { wch: 14 }, { wch: 16 }, { wch: 26 }, { wch: 45 },
    { wch: 45 }, { wch: 54 }, { wch: 48 }, { wch: 38 }, { wch: 42 }, { wch: 28 },
    { wch: 20 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 18 }, { wch: 18 },
    { wch: 20 }, { wch: 18 }, { wch: 18 }, { wch: 35 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "SEO-товары");
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

  return new Response(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="products_seo_export_${new Date().toISOString().slice(0, 10)}.xlsx"`,
    },
  });
}
