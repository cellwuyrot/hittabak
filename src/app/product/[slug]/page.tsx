import Header from "@/components/Header";
import Footer from "@/components/Footer";
import Link from "next/link";
import Image from "next/image";
import { prisma } from "@/lib/prisma";
import { notFound, permanentRedirect } from "next/navigation";
import AddToCartButton, { AddPackButton } from "@/components/AddToCartButton";
import CompareButton from "@/components/CompareButton";
import ProductGallery from "@/components/ProductGallery";
import CategoryTracker from "@/components/CategoryTracker";
import ProductReviews from "@/components/ProductReviews";
import QuickOrderButton from "@/components/QuickOrderButton";
import StockAlertButton from "@/components/StockAlertButton";
import ProductViewTracker from "@/components/ProductViewTracker";
import RecentlyViewed from "@/components/RecentlyViewed";
import type { Metadata } from "next";
import { getCategoryHref, getCategoryPathNodes, loadAllCategories } from "@/lib/catalogCategories";
import { serializeJsonLd } from "@/lib/serializeJsonLd";
import { DEFAULT_PRODUCT_TITLE_SUFFIX, getDistinctProductTitle } from "@/lib/productSeo";

export const revalidate = 60;

interface PageProps {
  params: Promise<{ slug: string }>;
}

const SITE_URL = "https://hittabak.ru";

function absoluteImageUrl(image: string): string {
  if (/^https?:\/\//i.test(image)) return image;
  return `${SITE_URL}${image.startsWith("/") ? "" : "/"}${image}`;
}

function normalizeComparable(value: string): string {
  return value.toLocaleLowerCase("ru-RU").replaceAll("ё", "е").replace(/\s+/g, " ").trim();
}

function decodeRouteSlug(slug: string): string {
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
}

async function redirectIfOldSlug(slug: string): Promise<void> {
  const savedRedirect = await prisma.productSlugRedirect.findUnique({ where: { oldSlug: slug } });
  if (savedRedirect?.newSlug) permanentRedirect(`/product/${encodeURIComponent(savedRedirect.newSlug)}`);
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const slug = decodeRouteSlug((await params).slug);
  const product = await prisma.product.findFirst({ where: { slug }, include: { category: true } });
  if (!product) {
    await redirectIfOldSlug(slug);
    return {};
  }

  const pageHeading = product.seoH1 || product.name;
  const originalTitle = product.metaTitle || `${pageHeading}${DEFAULT_PRODUCT_TITLE_SUFFIX}`;
  const fallbackHeading = originalTitle.endsWith(DEFAULT_PRODUCT_TITLE_SUFFIX)
    ? originalTitle.slice(0, -DEFAULT_PRODUCT_TITLE_SUFFIX.length)
    : null;
  const otherProducts = await prisma.product.findMany({
    where: {
      id: { not: product.id },
      OR: [
        { metaTitle: originalTitle },
        ...(fallbackHeading ? [
          { metaTitle: "", seoH1: fallbackHeading },
          { metaTitle: "", seoH1: "", name: fallbackHeading },
        ] : []),
      ],
    },
    select: { name: true, seoH1: true, color: true, country: true },
  });
  const title = getDistinctProductTitle(originalTitle, product, otherProducts);
  const description = product.metaDescription
    || (product.description ? product.description.slice(0, 160) : `${pageHeading} по цене ${product.price} ₽. ${product.brand ? `Бренд: ${product.brand}.` : ""} Купить в интернет-магазине hittabak с доставкой.`);
  const keywords = [product.tags, product.searchQueries, product.name, product.brand, product.category.name, "купить", "hittabak"]
    .filter(Boolean)
    .join(", ");
  const canonical = `${SITE_URL}/product/${encodeURIComponent(slug)}`;

  return {
    title,
    description,
    keywords,
    openGraph: {
      title,
      description,
      type: "website",
      locale: "ru_RU",
      url: canonical,
      images: product.image ? [{ url: absoluteImageUrl(product.image), alt: product.imageAlt || pageHeading }] : [],
    },
    alternates: { canonical },
  };
}

export default async function ProductPage({ params }: PageProps) {
  const slug = decodeRouteSlug((await params).slug);
  const product = await prisma.product.findFirst({
    where: { slug },
    include: {
      category: { include: { parent: true } },
      reviews: {
        where: { published: true },
        orderBy: { createdAt: "desc" },
        include: { user: { select: { name: true, email: true } } },
      },
    },
  });
  if (!product) {
    await redirectIfOldSlug(slug);
    notFound();
  }

  const pageHeading = product.seoH1 || product.name;
  const categoryTree = await loadAllCategories();
  const productCategoryPath = getCategoryPathNodes(product.categoryId, categoryTree);
  const productCategoryHref = getCategoryHref(product.categoryId, categoryTree);

  // Related products first favor the same taste/flavor from another country,
  // then other products in the same category.
  const relatedCandidates = await prisma.product.findMany({
    where: {
      id: { not: product.id },
      OR: [
        { categoryId: product.categoryId },
        ...(product.flavorProfile && product.brand
          ? [{ flavorProfile: product.flavorProfile, brand: product.brand }]
          : []),
      ],
    },
    take: 80,
    include: { category: true },
  });
  const currentFlavor = normalizeComparable(product.flavorProfile || "");
  const currentCountry = normalizeComparable(product.country || "");
  const related = relatedCandidates
    .map((candidate) => {
      const sameFlavor = !!currentFlavor && normalizeComparable(candidate.flavorProfile || "") === currentFlavor;
      const differentCountry = !!currentCountry && !!candidate.country && normalizeComparable(candidate.country) !== currentCountry;
      const sameBrand = !!product.brand && normalizeComparable(candidate.brand) === normalizeComparable(product.brand);
      const score = (sameFlavor && differentCountry ? 100 : 0) + (sameFlavor ? 50 : 0) + (sameBrand ? 10 : 0) + (candidate.categoryId === product.categoryId ? 5 : 0);
      return { product: candidate, score };
    })
    .sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name, "ru"))
    .slice(0, 4)
    .map((item) => item.product);

  const avgRating = product.reviews.length > 0
    ? product.reviews.reduce((sum, r) => sum + r.rating, 0) / product.reviews.length
    : 0;

  const images = [product.image, product.image2, product.image3, product.image4].filter(Boolean).map(absoluteImageUrl);
  const priceValidUntil = new Date();
  priceValidUntil.setFullYear(priceValidUntil.getFullYear() + 1);
  const barcode = product.barcode.trim();
  const gtinProperty = /^\d{8,14}$/.test(barcode) ? { gtin: barcode } : {};
  const additionalProperties = [
    ["Страна производства", product.country],
    ["Вкусовой профиль", product.flavorProfile],
    ["Крепость", product.strength],
    ["Формат", product.productFormat],
    ["Совместимость", product.compatibility],
    ["Количество в упаковке", product.packSize ? `${product.packSize} шт.` : ""],
  ].filter(([, value]) => !!value).map(([name, value]) => ({
    "@type": "PropertyValue",
    name,
    value,
  }));

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: pageHeading,
    description: product.description || pageHeading,
    image: images.length > 0 ? images : undefined,
    brand: product.brand ? { "@type": "Brand", name: product.brand } : undefined,
    sku: product.code || product.id,
    mpn: product.code || undefined,
    ...gtinProperty,
    color: product.color || undefined,
    countryOfOrigin: product.country ? { "@type": "Country", name: product.country } : undefined,
    weight: product.weight ? { "@type": "QuantitativeValue", value: product.weight, unitCode: "KGM" } : undefined,
    category: product.category.name,
    url: `${SITE_URL}/product/${product.slug}`,
    keywords: [product.tags, product.searchQueries].filter(Boolean).join(", ") || undefined,
    additionalProperty: additionalProperties.length ? additionalProperties : undefined,
    offers: {
      "@type": "Offer",
      url: `${SITE_URL}/product/${product.slug}`,
      priceCurrency: "RUB",
      price: product.price,
      priceValidUntil: priceValidUntil.toISOString().split("T")[0],
      availability: product.inStock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
      seller: { "@type": "Organization", name: "hittabak" },
      hasMerchantReturnPolicy: {
        "@type": "MerchantReturnPolicy",
        applicableCountry: "RU",
        returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
        merchantReturnDays: 14,
        returnMethod: "https://schema.org/ReturnByMail",
        returnFees: "https://schema.org/FreeReturn",
      },
      shippingDetails: {
        "@type": "OfferShippingDetails",
        shippingDestination: { "@type": "DefinedRegion", addressCountry: "RU" },
        deliveryTime: {
          "@type": "ShippingDeliveryTime",
          handlingTime: { "@type": "QuantitativeValue", minValue: 1, maxValue: 3, unitCode: "DAY" },
          transitTime: { "@type": "QuantitativeValue", minValue: 1, maxValue: 7, unitCode: "DAY" },
        },
      },
    },
    ...(product.reviews.length > 0 ? {
      aggregateRating: {
        "@type": "AggregateRating",
        ratingValue: avgRating.toFixed(1),
        reviewCount: product.reviews.length,
        bestRating: 5,
        worstRating: 1,
      },
      review: product.reviews.slice(0, 5).map((r) => ({
        "@type": "Review",
        author: { "@type": "Person", name: r.authorName || (r.user ? (r.user.name || r.user.email.split("@")[0]) : "Аноним") },
        datePublished: r.createdAt.toISOString().split("T")[0],
        reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5, worstRating: 1 },
        reviewBody: r.text || undefined,
      })),
    } : {}),
  };

  const breadcrumbItems = [
    { name: "Главная", url: `${SITE_URL}/` },
    { name: "Каталог", url: `${SITE_URL}/catalog` },
    ...productCategoryPath.map((category) => ({
      name: category.name,
      url: `${SITE_URL}${getCategoryHref(category.id, categoryTree)}`,
    })),
    { name: pageHeading },
  ];
  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: breadcrumbItems.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      ...( "url" in item ? { item: item.url } : {}),
    })),
  };

  return (
    <>
      <Header />
      <CategoryTracker categoryId={product.categoryId} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbLd) }} />
      <ProductViewTracker id={product.id} name={pageHeading} slug={product.slug} price={product.price} image={product.image} />
      <main className="flex-1 bg-bg-light">
        <div className="max-w-6xl mx-auto px-3 sm:px-4 py-4 sm:py-6">
          <nav className="flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm text-text-gray mb-4 sm:mb-6 flex-wrap">
            <Link href="/" className="hover:text-primary">Главная</Link>
            <span>/</span>
            <Link href="/catalog" className="hover:text-primary">Каталог</Link>
            <span>/</span>
            {productCategoryPath.map((category) => (
              <span key={category.id} className="inline-flex items-center gap-1.5 sm:gap-2">
                <Link href={getCategoryHref(category.id, categoryTree)} className="hover:text-primary">{category.name}</Link>
                <span>/</span>
              </span>
            ))}
            <span className="text-text-dark">{pageHeading}</span>
          </nav>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-8">
            <ProductGallery
              images={[product.image, product.image2, product.image3, product.image4].filter(Boolean)}
              name={pageHeading}
              imageAlt={product.imageAlt || pageHeading}
              discount={product.oldPrice ? Math.round(((product.oldPrice - product.price) / product.oldPrice) * 100) : 0}
            />

            <div>
              <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-text-dark mb-3 sm:mb-4">{pageHeading}</h1>

              <div className="flex items-center gap-2 mb-4">
                {product.inStock > 0 ? (
                  <span className="text-success text-sm font-medium">{product.availabilityText || `В наличии: ${product.inStock} шт.`}</span>
                ) : (
                  <div className="space-y-2">
                    <span className="text-danger text-sm font-medium block">{product.availabilityText || "Сейчас нет в наличии — оформите предзаказ, привезём под заказ"}</span>
                    <StockAlertButton productId={product.id} />
                  </div>
                )}
              </div>

              <div className="mb-4 sm:mb-6">
                <div className="flex items-baseline gap-2 sm:gap-3">
                  <span className="text-2xl sm:text-3xl font-bold text-primary">{product.price.toLocaleString("ru-RU")} ₽</span>
                  {product.oldPrice && <span className="text-sm sm:text-lg text-text-light line-through">{product.oldPrice.toLocaleString("ru-RU")} ₽</span>}
                </div>
              </div>

              <div className="space-y-2 mb-4 sm:mb-6 text-xs sm:text-sm">
                {product.brand && <div className="flex gap-2"><span className="text-text-gray w-28 flex-shrink-0">Бренд:</span><span className="text-text-dark font-medium">{product.brand}</span></div>}
                {product.country && <div className="flex gap-2"><span className="text-text-gray w-28 flex-shrink-0">Страна:</span><span className="text-text-dark font-medium">{product.country}</span></div>}
                {product.flavorProfile && <div className="flex gap-2"><span className="text-text-gray w-28 flex-shrink-0">Вкус:</span><span className="text-text-dark font-medium">{product.flavorProfile}</span></div>}
                {product.strength && <div className="flex gap-2"><span className="text-text-gray w-28 flex-shrink-0">Крепость:</span><span className="text-text-dark font-medium">{product.strength}</span></div>}
                {product.productFormat && <div className="flex gap-2"><span className="text-text-gray w-28 flex-shrink-0">Формат:</span><span className="text-text-dark font-medium">{product.productFormat}</span></div>}
                {product.compatibility && <div className="flex gap-2"><span className="text-text-gray w-28 flex-shrink-0">Совместимость:</span><span className="text-text-dark font-medium">{product.compatibility}</span></div>}
                {product.productType && <div className="flex gap-2"><span className="text-text-gray w-28 flex-shrink-0">Тип:</span><span className="text-text-dark font-medium">{product.productType}</span></div>}
                {product.color && <div className="flex gap-2"><span className="text-text-gray w-28 flex-shrink-0">Цвет:</span><span className="text-text-dark font-medium">{product.color}</span></div>}
                {product.packSize && <div className="flex gap-2"><span className="text-text-gray w-28 flex-shrink-0">В упаковке:</span><span className="text-text-dark font-medium">{product.packSize} шт.</span></div>}
                {product.code && <div className="flex gap-2"><span className="text-text-gray w-28 flex-shrink-0">Артикул:</span><span className="text-text-dark font-medium">{product.code}</span></div>}
                {product.barcode && <div className="flex gap-2"><span className="text-text-gray w-28 flex-shrink-0">Штрихкод:</span><span className="text-text-dark font-medium">{product.barcode}</span></div>}
                {product.weight != null && <div className="flex gap-2"><span className="text-text-gray w-28 flex-shrink-0">Вес:</span><span className="text-text-dark font-medium">{product.weight} кг</span></div>}
                {product.volume != null && <div className="flex gap-2"><span className="text-text-gray w-28 flex-shrink-0">Объём:</span><span className="text-text-dark font-medium">{product.volume} м³</span></div>}
                {product.expirationDate && <div className="flex gap-2"><span className="text-text-gray w-28 flex-shrink-0">Годен до:</span><span className="text-text-dark font-medium">{product.expirationDate}</span></div>}
                <div className="flex gap-2"><span className="text-text-gray w-28 flex-shrink-0">Категория:</span><Link href={productCategoryHref} className="text-primary hover:underline">{productCategoryPath.map((item) => item.name).join(" / ") || product.category.name}</Link></div>
              </div>

              <div className="space-y-2 mb-3">
                <div className="flex flex-col sm:flex-row gap-3">
                  <AddToCartButton productId={product.id} inStock={product.inStock} />
                  <CompareButton productId={product.id} productName={pageHeading} />
                </div>
                {product.packSize && product.packSize > 1 && <AddPackButton productId={product.id} inStock={product.inStock} packSize={product.packSize} price={product.price} />}
              </div>

              {product.inStock > 0 && <div className="mb-4"><QuickOrderButton productId={product.id} productName={pageHeading} /></div>}

              {product.description && (
                <div className="border-t border-border pt-6">
                  <h2 className="text-lg font-bold text-text-dark mb-3">Описание</h2>
                  <div className="text-text-gray leading-relaxed whitespace-pre-line">{product.description}</div>
                </div>
              )}
            </div>
          </div>

          <ProductReviews
            productId={product.id}
            reviews={product.reviews.map((r) => ({
              id: r.id,
              rating: r.rating,
              text: r.text,
              createdAt: r.createdAt.toISOString(),
              userName: r.authorName || (r.user ? (r.user.name || r.user.email.split("@")[0]) : "Аноним"),
            }))}
            avgRating={avgRating}
          />

          {related.length > 0 && (
            <div className="mt-12">
              <h2 className="text-xl font-bold text-text-dark mb-4">Похожие вкусы и товары</h2>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {related.map((p) => (
                  <Link key={p.id} href={`/product/${p.slug}`} className="bg-bg-white rounded-xl border border-border p-4 hover:shadow-lg transition-shadow">
                    <div className="relative aspect-square mb-3 bg-bg-light rounded-lg flex items-center justify-center overflow-hidden">
                      {p.image ? <Image src={p.image} alt={p.imageAlt || p.seoH1 || p.name} fill className="object-contain p-2" /> : <span className="text-text-light text-2xl">📦</span>}
                    </div>
                    <h3 className="text-sm font-medium text-text-dark line-clamp-2 mb-2">{p.seoH1 || p.name}</h3>
                    <span className="font-bold text-primary">{p.price.toLocaleString("ru-RU")} ₽</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
        <RecentlyViewed />
      </main>
      <Footer />
    </>
  );
}
