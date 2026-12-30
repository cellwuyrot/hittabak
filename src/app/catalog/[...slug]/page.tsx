import { sanitizeRichText } from "@/lib/sanitizeRichText";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ProductCard from "@/components/ProductCard";
import CatalogFilters from "@/components/CatalogFilters";
import Pagination, { PER_PAGE } from "@/components/Pagination";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import Breadcrumbs from "@/components/Breadcrumbs";
import { getCategoryHref, getDescendantIds, getLegacyCategoryTarget, getNoColorCategoryParent, loadAllCategories } from "@/lib/catalogCategories";


import { findUniqueCategoryBySlug, getCatalogMetadata, getCatalogPageNumber } from "@/lib/catalogSeo";
import MobileFilterDrawer from "@/components/MobileFilterDrawer";
import { serializeJsonLd } from "@/lib/serializeJsonLd";
export const revalidate = 60;

function withQuery(path: string, params: Record<string, string | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (typeof value === "string" && value) query.set(key, value);
  return query.size ? `${path}?${query}` : path;
}

async function resolveCategory(slugSegments: string[]) {
  const categories = await loadAllCategories();
  const path = [];
  let parentId: string | null = null;
  for (const slug of slugSegments) {
    const category = categories.find((item) => item.slug === slug && item.parentId === parentId);
    if (!category) return null;
    path.push(category);
    parentId = category.id;
  }
  const category = path[path.length - 1];
  if (!category) return null;
  const children = categories.filter((item) => item.parentId === category.id);
  return { category, categories, path, children };
}

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const resolved = await resolveCategory(slug);
  if (!resolved) return {};
  const { category, categories } = resolved;
  const fullCategory = await prisma.category.findUnique({ where: { id: category.id } });
  if (!fullCategory) return {};
  const canonicalPath = getCategoryHref(category.id, categories);
  const title = fullCategory.metaTitle || `${category.name} — купить в hittabak`;
  const description = fullCategory.metaDescription || `Купить ${category.name} в магазине hittabak. Широкий ассортимент, выгодные цены, доставка по Москве и МО.`;
  return getCatalogMetadata({
    title,
    description,
    openGraph: { title, description, locale: "ru_RU", type: "website" },
  }, canonicalPath, query);
}

interface PageProps {
  params: Promise<{ slug: string[] }>;
  searchParams: Promise<Record<string, string | undefined>>;
}

async function CategoryContent({
  slugSegments,
  searchParams,
}: {
  slugSegments: string[];
  searchParams: Record<string, string | undefined>;
}) {
  const resolved = await resolveCategory(slugSegments);
  if (!resolved) {
    const categories = await loadAllCategories();
    const legacy = findUniqueCategoryBySlug(slugSegments.at(-1), categories);
    if (!legacy) notFound();
    permanentRedirect(withQuery(getCategoryHref(legacy.id, categories), searchParams));
  }
  const { category, categories, path, children } = resolved;
  const fullCategory = await prisma.category.findUnique({ where: { id: category.id } });
  if (!fullCategory) notFound();

  const categoryPath = getCategoryHref(category.id, categories);
  const noColorParent = getNoColorCategoryParent(category, categories);
  if (noColorParent) {
    const parentHasOwnProducts = await prisma.product.findFirst({
      where: { categoryId: noColorParent.id },
      select: { id: true },
    });
    if (!parentHasOwnProducts) {
      permanentRedirect(withQuery(getCategoryHref(noColorParent.id, categories), searchParams));
    }
  }

  const legacyTarget = getLegacyCategoryTarget(category, categories);
  if (legacyTarget) {
    const count = await prisma.product.count({ where: { categoryId: { in: getDescendantIds(category.id, categories) } } });
    if (count === 0) permanentRedirect(withQuery(getCategoryHref(legacyTarget.id, categories), searchParams));
  }

  const sort = searchParams.sort || "popular";
  const priceFrom = searchParams.priceFrom ? Number(searchParams.priceFrom) : undefined;
  const priceTo = searchParams.priceTo ? Number(searchParams.priceTo) : undefined;
  const brands = searchParams.brands?.split(",").filter(Boolean);
  const types = searchParams.types?.split(",").filter(Boolean);
  const colors = searchParams.colors?.split(",").filter(Boolean);

  const categoryIds = getDescendantIds(category.id, categories);
  const baseWhere: Record<string, unknown> = { categoryId: { in: categoryIds } };

  const where: Record<string, unknown> = { ...baseWhere };
  const andFilters: Record<string, unknown>[] = [];
  const search = searchParams.search?.trim();
  if (search) {
    andFilters.push({
      OR: [
        { name: { contains: search } },
        { seoH1: { contains: search } },
        { description: { contains: search } },
        { brand: { contains: search } },
        { country: { contains: search } },
        { flavorProfile: { contains: search } },
        { tags: { contains: search } },
        { searchQueries: { contains: search } },
      ],
    });
  }
  if (priceFrom !== undefined || priceTo !== undefined) {
    const priceFilter: Record<string, number> = {};
    if (priceFrom !== undefined) priceFilter.gte = priceFrom;
    if (priceTo !== undefined) priceFilter.lte = priceTo;
    andFilters.push({ price: priceFilter });
  }
  if (brands && brands.length > 0) {
    andFilters.push({
      brand: { in: brands },
    });
  }
  if (types && types.length > 0) andFilters.push({ productType: { in: types } });
  if (colors && colors.length > 0) andFilters.push({ color: { in: colors } });
  if (andFilters.length > 0) where.AND = andFilters;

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

  const [totalCount, rawProducts, catProducts] = await Promise.all([
    countQuery,
    prisma.product.findMany({ where, orderBy, include: { category: { include: { parent: true } } }, take: PER_PAGE, skip }),
    prisma.product.findMany({
      where: baseWhere,
      select: { brand: true, productType: true, color: true, price: true, categoryId: true },
    }),
  ]);

  const hasOwnProducts = catProducts.some((product) => product.categoryId === category.id);
  const visibleChildren = hasOwnProducts ? children
    : children.filter((child) => !getNoColorCategoryParent(child, categories));

  const products = sort === "name"
    ? [...rawProducts].sort((a, b) => a.name.localeCompare(b.name, "ru"))
    : rawProducts;

  const allBrands = [...new Set(catProducts.map((p) => p.brand).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ru"));
  const allTypes = [...new Set(catProducts.map((p) => p.productType).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ru"));
  const allColors = [...new Set(catProducts.map((p) => p.color).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ru"));
  const prices = catProducts.map((p) => p.price);
  const minPrice = prices.length ? Math.min(...prices) : 0;
  const maxPrice = prices.length ? Math.max(...prices) : 10000;

  const collectionLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: category.name,
    description: fullCategory.metaDescription || `Купить ${category.name} в магазине hittabak`,
    url: `https://hittabak.ru${categoryPath}`,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: totalCount,
      itemListElement: products.map((p, i) => ({
        "@type": "ListItem",
        position: skip + i + 1,
        url: `https://hittabak.ru/product/${p.slug}`,
        item: {
          "@type": "Product",
          name: p.name,
          url: `https://hittabak.ru/product/${p.slug}`,
          image: p.image || undefined,
          offers: {
            "@type": "Offer",
            priceCurrency: "RUB",
            price: p.price,
            availability: p.inStock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
            itemCondition: "https://schema.org/NewCondition",
          },
        },
      })),
    },
  };

  const breadcrumbItems = [
    { label: "Каталог", href: "/catalog" },
    ...path.slice(0, -1).map((item) => ({ label: item.name, href: getCategoryHref(item.id, categories) })),
    { label: category.name },
  ];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(collectionLd) }} />
      <Breadcrumbs items={breadcrumbItems} />

      <h1 className="text-2xl font-bold text-text-dark mb-6">{category.name}</h1>

      {fullCategory.seoText && (
        <div className="text-text-gray text-sm leading-relaxed mb-6 prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: sanitizeRichText(fullCategory.seoText) }} />
      )}

      {visibleChildren.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-6">
          {visibleChildren.map((sub) => (
            <Link key={sub.id} href={getCategoryHref(sub.id, categories)}
              className="px-4 py-2 bg-bg-white border border-border rounded-lg text-sm text-text-gray hover:text-primary hover:border-primary/30 transition-colors">
              {sub.name}
            </Link>
          ))}
        </div>
      )}

      <div className="lg:hidden mb-4">
        <MobileFilterDrawer brands={allBrands} productTypes={allTypes} colors={allColors} minPrice={minPrice} maxPrice={maxPrice} />
      </div>
      <div className="flex gap-6">
        <div className="hidden lg:block w-72 flex-shrink-0">
          <CatalogFilters
            brands={allBrands}
            productTypes={allTypes}
            colors={allColors}
            minPrice={minPrice}
            maxPrice={maxPrice}
          />
        </div>

        <div className="flex-1">
          <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
            <p className="text-sm text-text-gray">
              {"Подобрано: "}
              <strong className="text-text-dark">{totalCount}{" товаров"}</strong>
              {Math.ceil(totalCount / PER_PAGE) > 1 ? <span className="text-text-light">{` (стр. ${page} из ${Math.ceil(totalCount / PER_PAGE)})`}</span> : null}
            </p>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-text-gray">Сортировка:</span>
              <SortLinks current={sort} searchParams={searchParams} />
            </div>
          </div>

          {products.length === 0 ? (
            <div className="bg-bg-white rounded-xl border border-border p-12 text-center">
              <svg className="w-16 h-16 text-text-light mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <p className="text-text-gray text-lg font-medium">Товары не найдены</p>
              <p className="text-text-light text-sm mt-2 mb-4">Попробуйте изменить параметры фильтра или посмотреть все товары</p>
              <Link href="/catalog" className="inline-block px-6 py-2.5 bg-primary text-white rounded-lg text-sm hover:bg-primary-dark transition-colors">Все товары</Link>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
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
    </>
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
    <div className="flex gap-2 flex-wrap">
      {sorts.map((s) => (
        <Link
          key={s.key}
          href={withQuery("", { ...searchParams, page: undefined, sort: s.key })}
          className={`px-3 py-1 rounded-md transition-colors ${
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

export default async function CategoryPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const resolvedParams = await searchParams;

  return (
    <>
      <Header />
      <main className="flex-1">
        <div className="max-w-7xl mx-auto px-4 py-6">
          <CategoryContent slugSegments={slug} searchParams={resolvedParams} />
        </div>
      </main>
      <Footer />
    </>
  );
}
