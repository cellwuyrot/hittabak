import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { slugify } from "@/lib/slugify";
import { sanitizeRichText } from "@/lib/sanitizeRichText";
import { hasNewsAutomationAccess, parseNewsSourceUrls } from "@/lib/newsAutomationAuth";
import { moscowCalendarDayBounds } from "@/lib/newsSchedule";

export const runtime = "nodejs";

function authFailure(request: Request): Response | null {
  const configuredToken = process.env.NEWS_AUTOMATION_TOKEN?.trim() ?? "";
  if (configuredToken.length < 32) {
    return Response.json({ error: "Автоматизация новостей не настроена" }, { status: 503 });
  }
  if (!hasNewsAutomationAccess(request)) {
    return Response.json({ error: "Не авторизован" }, { status: 401 });
  }
  return null;
}

function text(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function imageValue(value: unknown): string {
  const image = text(value, 2048);
  if (!image || (image.startsWith("/") && !image.startsWith("//"))) return image;
  try {
    const parsed = new URL(image);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password ? parsed.href : "";
  } catch {
    return "";
  }
}

function parseScenarioSummary(value: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const scenario = parsed as Record<string, unknown>;
    const product = scenario.selectedProduct;
    const selectedProduct = product && typeof product === "object" && !Array.isArray(product)
      ? product as Record<string, unknown>
      : null;
    return {
      ...(typeof scenario.topic === "string" ? { topic: scenario.topic.slice(0, 240) } : {}),
      ...(typeof scenario.focusKeyword === "string" ? { focusKeyword: scenario.focusKeyword.slice(0, 160) } : {}),
      ...(typeof scenario.readerQuestion === "string" ? { readerQuestion: scenario.readerQuestion.slice(0, 240) } : {}),
      ...(selectedProduct
        ? {
          selectedProduct: {
            ...(typeof selectedProduct.name === "string" ? { name: selectedProduct.name.slice(0, 180) } : {}),
            ...(typeof selectedProduct.slug === "string" ? { slug: selectedProduct.slug.slice(0, 180) } : {}),
          },
        }
        : {}),
    };
  } catch {
    return {};
  }
}

function isUniqueConstraintError(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error
    && (error as { code?: unknown }).code === "P2002");
}

async function createUniqueSlug(title: string): Promise<string> {
  const base = slugify(title).slice(0, 180) || `news-${Date.now()}`;
  let slug = base;
  let counter = 2;
  while (await prisma.news.findUnique({ where: { slug }, select: { id: true } })) {
    slug = `${base}-${counter}`;
    counter++;
  }
  return slug;
}

export async function GET(request: Request) {
  const failure = authFailure(request);
  if (failure) return failure;

  const [products, recentNews] = await Promise.all([
    prisma.product.findMany({
      where: { inStock: { gt: 0 } },
      orderBy: { updatedAt: "desc" },
      take: 30,
      select: {
        name: true,
        slug: true,
        description: true,
        brand: true,
        productType: true,
        availabilityText: true,
        compatibility: true,
        flavorProfile: true,
        strength: true,
        productFormat: true,
        image: true,
        updatedAt: true,
        category: { select: { name: true, slug: true } },
      },
    }),
    prisma.news.findMany({
      where: {
        OR: [
          { published: true },
          { published: false, workflowStatus: { in: ["draft", "approved"] }, automationKey: { not: null } },
        ],
      },
      orderBy: [{ createdAt: "desc" }],
      take: 240,
      select: {
        title: true,
        slug: true,
        excerpt: true,
        scenario: true,
        published: true,
        workflowStatus: true,
        createdAt: true,
        publishedAt: true,
      },
    }),
  ]);

  const baseUrl = new URL(process.env.NEXT_PUBLIC_BASE_URL || "https://hittabak.ru").origin;
  const internalLinks = [
    { label: "Каталог", href: "/catalog" },
    { label: "Каталог устройств", href: "/catalog/devices" },
    { label: "Каталог стиков", href: "/catalog/sticks" },
    { label: "Новости и статьи", href: "/news" },
    { label: "О магазине", href: "/about" },
    { label: "Контакты и адреса", href: "/contacts" },
    ...products.map((product) => ({
      label: product.name,
      href: `/product/${product.slug}`,
      image: imageValue(product.image),
    })),
  ];

  return Response.json({
    generatedAt: new Date().toISOString(),
    timeZone: "Europe/Moscow",
    baseUrl,
    internalLinks,
    products: products.map((product) => ({
      name: product.name,
      slug: product.slug,
      description: product.description,
      brand: product.brand,
      productType: product.productType,
      availabilityText: product.availabilityText,
      compatibility: product.compatibility,
      flavorProfile: product.flavorProfile,
      strength: product.strength,
      productFormat: product.productFormat,
      image: imageValue(product.image),
      updatedAt: product.updatedAt,
      category: product.category.name,
    })),
    recentNews: recentNews.map((news) => ({
      title: news.title,
      slug: news.slug,
      excerpt: news.excerpt,
      published: news.published,
      workflowStatus: news.workflowStatus,
      createdAt: news.createdAt.toISOString(),
      ...(news.publishedAt ? { publishedAt: news.publishedAt.toISOString() } : {}),
      ...parseScenarioSummary(news.scenario),
    })),
    trustedSources: parseNewsSourceUrls(process.env.NEWS_AGENT_SOURCE_ALLOWLIST ?? ""),
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const failure = authFailure(request);
  if (failure) return failure;

  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Некорректный JSON" }, { status: 400 });
  }

  const action = text(body.action, 40);
  if (action === "publish-approved") {
    const now = new Date();
    const { start, end } = moscowCalendarDayBounds(now);
    const due = await prisma.news.findFirst({
      where: {
        published: false,
        workflowStatus: "approved",
        scheduledAt: { gte: start, lt: end, lte: now },
      },
      orderBy: { scheduledAt: "asc" },
      select: { id: true, slug: true, title: true },
    });
    if (!due) return Response.json({ published: false, reason: "Нет одобренной статьи на сегодня" });

    const result = await prisma.news.updateMany({
      where: {
        id: due.id,
        published: false,
        workflowStatus: "approved",
        scheduledAt: { gte: start, lt: end, lte: now },
      },
      data: {
        published: true,
        workflowStatus: "published",
        publishedAt: now,
      },
    });
    if (result.count === 0) return Response.json({ published: false, reason: "Статус уже изменён" });

    revalidatePath("/");
    revalidatePath("/news");
    revalidatePath(`/news/${due.slug}`);
    return Response.json({
      published: true,
      id: due.id,
      slug: due.slug,
      title: due.title,
      publishedAt: now.toISOString(),
    });
  }

  if (action !== "create-draft") {
    return Response.json({ error: "Неизвестное действие" }, { status: 400 });
  }

  const automationKey = text(body.automationKey, 120);
  const title = text(body.title, 180);
  const excerpt = text(body.excerpt, 600);
  const content = text(body.content, 50000);
  if (!/^[a-zA-Z0-9:_-]{4,120}$/.test(automationKey)) {
    return Response.json({ error: "Укажите корректный automationKey" }, { status: 400 });
  }
  if (title.length < 8 || content.length < 800) {
    return Response.json({ error: "Черновик слишком короткий или без заголовка" }, { status: 400 });
  }

  const existing = await prisma.news.findUnique({ where: { automationKey } });
  if (existing) return Response.json({ news: existing, reused: true });

  const scenarioValue = body.scenario;
  const scenario = typeof scenarioValue === "string"
    ? scenarioValue.slice(0, 16000)
    : JSON.stringify(scenarioValue ?? {}).slice(0, 16000);
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const news = await prisma.news.create({
        data: {
          title,
          slug: await createUniqueSlug(title),
          excerpt,
          content: sanitizeRichText(content),
          image: imageValue(body.image),
          type: "article",
          published: false,
          workflowStatus: "draft",
          publishedAt: null,
          scheduledAt: null,
          seoTitle: text(body.seoTitle, 90),
          metaDescription: text(body.metaDescription, 200),
          scenario,
          sourceUrls: JSON.stringify(parseNewsSourceUrls(body.sourceUrls)),
          automationKey,
        },
      });
      return Response.json({ news, reused: false }, { status: 201 });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        // Concurrent attempts can pass the initial lookup before either commits.
        const existingAfterRace = await prisma.news.findUnique({ where: { automationKey } });
        if (existingAfterRace) return Response.json({ news: existingAfterRace, reused: true });
        if (attempt < 4) continue; // Most likely a concurrent title/slug collision.
      }
      throw error;
    }
  }
  return Response.json({ error: "Не удалось создать уникальный черновик" }, { status: 409 });
}