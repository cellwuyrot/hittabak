import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ProductCard from "@/components/ProductCard";
import CatalogFilters from "@/components/CatalogFilters";
import MobileFilterDrawer from "@/components/MobileFilterDrawer";
import Pagination, { PER_PAGE } from "@/components/Pagination";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import type { Metadata } from "next";
import Breadcrumbs from "@/components/Breadcrumbs";
import { LEGACY_CATEGORY_TARGETS } from "@/lib/catalogCategories";
import { buildCategoryTreeWithCounts, type CategoryTreeNode, type CategoryTreeRow } from "@/lib/categoryTree";
import { getCatalogMetadata, getCatalogPageNumber } from "@/lib/catalogSeo";
import { notFound } from "next/navigation";


export const revalidate = 60;

const catalogMetadata: Metadata & { title: string } = {
  title: "Каталог товаров — hittabak | Устройства и стики по выгодным ценам",
  description: "Каталог hittabak — устройства нагревания табака и стики. Широкий ассортимент IQOS, lil SOLID, MOK, Glo, TEO. Доставка по Москве и МО.",
  keywords: "каталог hittabak, устройства нагревания табака, стики, IQOS, Glo, lil SOLID, MOK, TEO, купить стики, купить нагреватель",
  openGraph: {
    title: "Каталог товаров — hittabak | Устройства и стики",
    description: "Устройства нагревания табака и стики — широкий ассортимент IQOS, lil SOLID, MOK, Glo, TEO",
    locale: "ru_RU",
    type: "website",
    images: [{ url: "https://hittabak.ru/opengraph-image" }],
  },
};

interface PageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  return getCatalogMetadata(catalogMetadata, "/catalog", await searchParams);
}

async function CatalogContent({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const search = searchParams.search?.trim();
  const sort = searchParams.sort || "popular";
  const priceFrom = searchParams.priceFrom ? Number(searchParams.priceFrom) : undefined;
  const priceTo = searchParams.priceTo ? Number(searchParams.priceTo) : undefined;
  const brands = searchParams.brands?.split(",").filter(Boolean);
  const types = searchParams.types?.split(",").filter(Boolean);
  const colors = searchParams.colors?.split(",").filter(Boolean);

  const where: Record<string, unknown> = {};
  if (search) {
    where.OR = [
      { name: { contains: search } },
      { seoH1: { contains: search } },
      { description: { contains: search } },
      { brand: { contains: search } },
      { country: { contains: search } },
      { flavorProfile: { contains: search } },
      { tags: { contains: search } },
      { searchQueries: { contains: search } },
    ];
  }
  if (priceFrom !== undefined || priceTo !== undefined) {
    where.price = {};
    if (priceFrom !== undefined) (where.price as Record<string, number>).gte = priceFrom;
    if (priceTo !== undefined) (where.price as Record<string, number>).lte = priceTo;
  }
  if (brands && brands.length > 0) where.brand = { in: brands };
  if (types && types.length > 0) where.productType = { in: types };
  if (colors && colors.length > 0) where.color = { in: colors };

  let orderBy: Record<string, string> = {};
  switch (sort) {
    case "price_asc": orderBy = { price: "asc" }; break;
    case "price_desc": orderBy = { price: "desc" }; break;
    case "name": orderBy = { name: "asc" }; break;
    default: orderBy = { createdAt: "desc" };
  }

  const page = getCatalogPageNumber(searchParams.page);
  if (page === null) notFound();

  const countQuery = prisma.product.count({ where });
  if (page > 1 && page > Math.ceil(await countQuery / PER_PAGE)) notFound();
  const skip = (page - 1) * PER_PAGE;

  const [totalCount, rawProducts, allProducts, categoryRows, categoryProductCounts] = await Promise.all([
    countQuery,
    prisma.product.findMany({ where, orderBy, include: { category: true }, take: PER_PAGE, skip }),
    prisma.product.findMany({ select: { brand: true, productType: true, color: true, price: true } }),
    prisma.category.findMany({
      select: { id: true, name: true, slug: true, icon: true, order: true, parentId: true },
      orderBy: [{ order: "asc" }, { name: "asc" }],
    }),
    prisma.product.groupBy({ by: ["categoryId"], _count: { _all: true } }),
  ]);

  const products = sort === "name"
    ? [...rawProducts].sort((a, b) => a.name.localeCompare(b.name, "ru"))
    : rawProducts;
  const directCategoryCounts = new Map(categoryProductCounts.map((item) => [item.categoryId, item._count._all]));
  const categories = buildCategoryTreeWithCounts(
    categoryRows as CategoryTreeRow[],
    directCategoryCounts,
  );

  const allBrands = [...new Set(allProducts.map((p) => p.brand).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ru"));
  const allTypes = [...new Set(allProducts.map((p) => p.productType).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ru"));
  const allColors = [...new Set(allProducts.map((p) => p.color).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ru"));
  const prices = allProducts.map((p) => p.price);
  const minPrice = prices.length ? Math.min(...prices) : 0;
  const maxPrice = prices.length ? Math.max(...prices) : 10000;

  const totalPages = Math.ceil(totalCount / PER_PAGE);

  return (
    <div className="flex flex-col lg:flex-row gap-4 lg:gap-6">
      <div className="hidden lg:block w-72 flex-shrink-0">
        <CatalogFilters
          brands={allBrands}
          productTypes={allTypes}
          colors={allColors}
          minPrice={minPrice}
          maxPrice={maxPrice}
        />

        <div className="mt-4 bg-bg-white rounded-xl border border-border p-5">
          <h3 className="font-bold text-text-dark mb-3">Категории</h3>
          <CategoryNavigation categories={categories} />
        </div>
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-4 gap-2 sm:gap-3">
          <MobileFilterDrawer
            brands={allBrands}
            productTypes={allTypes}
            colors={allColors}
            minPrice={minPrice}
            maxPrice={maxPrice}
          />
        </div>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-4 gap-2 sm:gap-3">
          <p className="text-xs sm:text-sm text-text-gray">
            {search ? <span>{"Поиск: \u00AB"}{search}{"\u00BB \u2014 "}</span> : null}
            {"Подобрано: "}
            <strong className="text-text-dark">{totalCount}{" товаров"}</strong>
            {totalPages > 1 ? <span className="text-text-light">{` (стр. ${page} из ${totalPages})`}</span> : null}
          </p>
          <div className="flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm">
            <span className="text-text-gray hidden sm:inline">Сортировка:</span>
            <SortLinks current={sort} searchParams={searchParams} />
          </div>
        </div>

        {products.length === 0 ? (
          <div className="bg-bg-white rounded-xl border border-border p-8 sm:p-12 text-center">
            <svg className="w-12 h-12 sm:w-16 sm:h-16 text-text-light mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <p className="text-text-gray text-base sm:text-lg font-medium">Товары не найдены</p>
            <p className="text-text-light text-xs sm:text-sm mt-2 mb-4">Попробуйте изменить параметры фильтра или посмотреть все товары</p>
            <Link href="/catalog" className="inline-block px-6 py-2.5 bg-primary text-white rounded-lg text-sm hover:bg-primary-dark transition-colors">Все товары</Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-4">
            {products.map((product) => (
              <ProductCard
                key={product.id}
                id={product.id}
                name={product.seoH1 || product.name}
                slug={product.slug}
                price={product.price}
                oldPrice={product.oldPrice}
                image={product.image}
                imageAlt={product.imageAlt}
                inStock={product.inStock}
                availabilityText={product.availabilityText}
                brand={product.brand}
                country={product.country}
                flavorProfile={product.flavorProfile}
                categorySlug={product.category.slug}
              />
            ))}
          </div>
        )}

        <Pagination currentPage={page} totalItems={totalCount} baseParams={searchParams} />
      </div>
    </div>
  );
}

function CategoryNavigation({
  categories,
  parentSlugs = [],
  depth = 0,
}: {
  categories: CategoryTreeNode<CategoryTreeRow>[];
  parentSlugs?: string[];
  depth?: number;
}) {
  return (
    <ul className={`${depth > 0 ? "ml-3 mt-1 border-l border-border pl-3" : ""} space-y-1`}>
      {categories.filter((category) => category.productCount > 0 || !LEGACY_CATEGORY_TARGETS[category.slug]).map((category) => {
        const path = [...parentSlugs, category.slug];
        return (
          <li key={category.id}>
            <Link
              href={`/catalog/${path.join("/")}`}
              className={`flex justify-between gap-2 py-1 transition-colors hover:text-primary ${depth === 0 ? "text-sm font-medium text-text-dark" : "text-xs text-text-gray"}`}
            >
              <span>{category.name}</span>
              <span className="shrink-0 text-text-light">({category.productCount})</span>
            </Link>
            {category.children.length > 0 && (
              <CategoryNavigation categories={category.children} parentSlugs={path} depth={depth + 1} />
            )}
          </li>
        );
      })}
    </ul>
  );
}

function SortLinks({ current, searchParams }: { current: string; searchParams: Record<string, string | undefined> }) {
  const sorts = [
    { key: "popular", label: "По популярности" },
    { key: "name", label: "По алфавиту" },
    { key: "price_asc", label: "По цене ↑" },
    { key: "price_desc", label: "По цене ↓" },
  ];
  return (
    <div className="flex gap-1.5 sm:gap-2 flex-wrap">
      {sorts.map((s) => (
        <Link
          key={s.key}
          href={`?${new URLSearchParams(Object.entries({ ...searchParams, page: undefined, sort: s.key }).filter((entry): entry is [string, string] => typeof entry[1] === "string"))}`}
          className={`px-2 sm:px-3 py-1 rounded-md transition-colors text-xs sm:text-sm ${
            current === s.key
              ? "bg-primary text-white"
              : "bg-bg-light text-text-gray hover:text-text-dark"
          }`}
        >
          {s.label}
        </Link>
      ))}
    </div>
  );
}

export default async function CatalogPage({ searchParams }: PageProps) {
  const resolvedParams = await searchParams;

  return (
    <>
      <Header />
      <main className="flex-1">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 py-4 sm:py-6">
          <Breadcrumbs items={[{ label: "Каталог" }]} />

          <h1 className="text-xl sm:text-2xl font-bold text-text-dark mb-1 sm:mb-2">Каталог товаров hittabak</h1>
          <p className="text-text-gray text-sm mb-4 sm:mb-6">Покупайте поштучно или упаковками со скидкой 10% — доставка</p>

          <CatalogContent searchParams={resolvedParams} />
        </div>
      </main>
      <Footer />
    </>
  );
}
