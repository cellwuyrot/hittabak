import { prepareNewsArticle } from "@/lib/newsArticle";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import Breadcrumbs from "@/components/Breadcrumbs";
import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import type { Metadata } from "next";

import { serializeJsonLd } from "@/lib/serializeJsonLd";
export const revalidate = 60;

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const decodedSlug = decodeURIComponent(slug);
  const news = await prisma.news.findUnique({ where: { slug: decodedSlug } });
  if (!news || !news.published) return {};

  const title = news.seoTitle || `${news.title} — hittabak`;
  const description = news.metaDescription || news.excerpt || news.content.replace(/<[^>]*>/g, "").slice(0, 160).trim();
  const baseUrl = new URL(process.env.NEXT_PUBLIC_BASE_URL || "https://hittabak.ru").origin;
  const url = `${baseUrl}/news/${news.slug}`;
  const publishedAt = news.publishedAt || news.createdAt;
  const imageUrl = news.image ? new URL(news.image, baseUrl).toString() : undefined;

  return {
    title,
    description,
    openGraph: {
      title: news.title,
      description,
      locale: "ru_RU",
      type: "article",
      url,
      publishedTime: publishedAt.toISOString(),
      modifiedTime: news.updatedAt.toISOString(),
      ...(imageUrl ? { images: [{ url: imageUrl, alt: news.title }] } : {}),
    },
    alternates: { canonical: url },
  };
}

export default async function NewsDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const decodedSlug = decodeURIComponent(slug);

  const news = await prisma.news.findUnique({ where: { slug: decodedSlug } });

  if (!news || !news.published) {
    notFound();
  }

  const plainText = news.content.replace(/<[^>]*>/g, "").trim();
  const wordCount = plainText ? plainText.split(/\s+/).length : 0;
  const { html: articleHtml, headings } = prepareNewsArticle(news.content);
  const publishedAt = news.publishedAt || news.createdAt;
  const baseUrl = new URL(process.env.NEXT_PUBLIC_BASE_URL || "https://hittabak.ru").origin;
  const articleUrl = `${baseUrl}/news/${news.slug}`;
  const imageUrl = news.image ? new URL(news.image, baseUrl).toString() : undefined;

  const newsArticleLd = {
    "@context": "https://schema.org",
    "@type": news.type === "delivery" ? "NewsArticle" : "Article",
    headline: news.title,
    description: news.metaDescription || news.excerpt || plainText.slice(0, 200),
    url: articleUrl,
    datePublished: publishedAt.toISOString(),
    dateModified: news.updatedAt.toISOString(),
    ...(imageUrl ? { image: [imageUrl] } : {}),
    author: {
      "@type": "Organization",
      name: "Hittabak",
      url: baseUrl,
    },
    publisher: {
      "@type": "Organization",
      name: "Hittabak",
      url: baseUrl,
      logo: {
        "@type": "ImageObject",
        url: `${baseUrl}/logo.png`,
      },
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": articleUrl,
    },
    wordCount,
    articleSection: news.type === "delivery" ? "Новости магазина" : "Статьи",
    inLanguage: "ru-RU",
  };

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Главная", item: `${baseUrl}/` },
      { "@type": "ListItem", position: 2, name: "Новости", item: `${baseUrl}/news` },
      { "@type": "ListItem", position: 3, name: news.title },
    ],
  };

  return (
    <>
      <Header />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(newsArticleLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbLd) }} />
      <main className="flex-1 bg-bg-light">
        <div className="max-w-3xl mx-auto px-4 py-8">
          <Breadcrumbs items={[
            { label: "Новости", href: "/news" },
            { label: news.title },
          ]} />
          <article className="bg-bg-white rounded-xl border border-border p-8">
            {news.image && (
              <div className="w-full h-64 bg-bg-light rounded-lg mb-6 overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageUrl} alt={news.title} className="w-full h-full object-cover" />
              </div>
            )}
            <h1 className="text-3xl font-bold text-text-dark mb-2">{news.title}</h1>
            <p className="text-sm text-text-gray mb-6">
              Опубликовано {publishedAt.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Moscow" })}
            </p>
            {headings.length >= 3 && (
              <nav aria-label="Содержание статьи" className="rounded-lg bg-bg-light p-5 mb-8">
                <h2 className="font-bold text-text-dark mb-3">Содержание</h2>
                <ol className="list-decimal pl-5 space-y-1 text-sm">
                  {headings.map((heading) => (
                    <li key={heading.id} className={heading.level === 3 ? "ml-4 text-text-gray" : ""}>
                      <a className="text-primary hover:underline" href={`#${heading.id}`}>{heading.title}</a>
                    </li>
                  ))}
                </ol>
              </nav>
            )}
            {/<\/?[a-z][^>]*>/i.test(news.content) ? (
              <div className="prose prose-sm max-w-none text-text-dark
                [&_a]:text-primary [&_a]:underline [&_a:hover]:text-primary-dark
                [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5
                [&_p]:mb-3 [&_li]:mb-1 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:mb-3 [&_h2]:mt-6
                [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:mt-5 [&_strong]:font-bold [&_em]:italic
                [&_img]:my-6 [&_img]:rounded-lg [&_img]:max-w-full [&_img]:h-auto"
                dangerouslySetInnerHTML={{ __html: articleHtml }}
              />
            ) : (
              <div className="text-text-dark leading-relaxed whitespace-pre-line">
                {news.content}
              </div>
            )}
          </article>
        </div>
      </main>
      <Footer />
    </>
  );
}
