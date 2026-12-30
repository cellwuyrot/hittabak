import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";
import { loadAllCategories } from "@/lib/catalogCategories";
import { buildCategorySitemapEntries, deduplicateSitemapEntries } from "@/lib/sitemapUrls";

export const revalidate = 300;

const BASE_URL = new URL(
  process.env.NEXT_PUBLIC_BASE_URL || "https://hittabak.ru",
).origin;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [categories, products, blogPosts, news] = await Promise.all([
    loadAllCategories(),
    prisma.product.findMany({ select: { slug: true, updatedAt: true, categoryId: true } }),
    prisma.blogPost.findMany({ where: { published: true }, select: { slug: true, updatedAt: true } }),
    prisma.news.findMany({ where: { published: true }, select: { slug: true, updatedAt: true } }),
  ]);

  const staticPages: MetadataRoute.Sitemap = [
    { url: BASE_URL, lastModified: new Date(), changeFrequency: "daily", priority: 1 },
    { url: `${BASE_URL}/catalog`, lastModified: new Date(), changeFrequency: "daily", priority: 0.9 },
    { url: `${BASE_URL}/news`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.8 },
    { url: `${BASE_URL}/about`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.5 },
    { url: `${BASE_URL}/stores`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.7 },
    { url: `${BASE_URL}/faq`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.6 },
    { url: `${BASE_URL}/contacts`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.5 },
    { url: `${BASE_URL}/referral`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.5 },
  ];

  const categoryIdsWithProducts = new Set(products.map((product) => product.categoryId));
  const categoryPages = buildCategorySitemapEntries(BASE_URL, categories, categoryIdsWithProducts);

  const productPages: MetadataRoute.Sitemap = products.map((p) => ({
    url: `${BASE_URL}/product/${encodeURIComponent(p.slug)}`,
    lastModified: p.updatedAt,
    changeFrequency: "weekly" as const,
    priority: 0.7,
  }));

  const blogPages: MetadataRoute.Sitemap = blogPosts.map((b) => ({
    url: `${BASE_URL}/blog/${encodeURIComponent(b.slug)}`,
    lastModified: b.updatedAt,
    changeFrequency: "monthly" as const,
    priority: 0.6,
  }));

  const newsPages: MetadataRoute.Sitemap = news.map((n) => ({
    url: `${BASE_URL}/news/${encodeURIComponent(n.slug)}`,
    lastModified: n.updatedAt,
    changeFrequency: "monthly" as const,
    priority: 0.6,
  }));

  return deduplicateSitemapEntries([
    ...staticPages,
    ...categoryPages,
    ...productPages,
    ...blogPages,
    ...newsPages,
  ]);
}
