import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/prisma";
import { GET as automationNewsGet } from "../../src/app/api/automation/news/route";

const token = "news-context-test-secret-".padEnd(48, "x");

test("automation context includes product-card images and active article topic summaries", async () => {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const categoryId = `news-context-category-${suffix}`;
  const productId = `news-context-product-${suffix}`;
  const activeDraftSlug = `news-context-draft-${suffix}`;
  const publishedSlug = `news-context-published-${suffix}`;
  const manualDraftSlug = `news-context-manual-${suffix}`;
  const previous = process.env.NEWS_AUTOMATION_TOKEN;
  process.env.NEWS_AUTOMATION_TOKEN = token;

  try {
    await prisma.category.create({ data: { id: categoryId, name: "Тестовая категория", slug: categoryId } });
    await prisma.product.create({
      data: {
        id: productId,
        name: "Тестовое устройство для новости",
        slug: productId,
        image: "/uploads/news-context-product.webp",
        inStock: 4,
        categoryId,
      },
    });

    await prisma.news.createMany({
      data: [
        {
          title: "Черновик для проверки контекста",
          slug: activeDraftSlug,
          published: false,
          workflowStatus: "draft",
          automationKey: `context:${suffix}`,
          scenario: JSON.stringify({
            topic: "Проверка совместимости тестового устройства",
            focusKeyword: "совместимость устройства",
            readerQuestion: "Как проверить совместимость модели?",
            selectedProduct: { name: "Тестовое устройство для новости" },
          }),
        },
        {
          title: "Опубликованная статья для проверки контекста",
          slug: publishedSlug,
          published: true,
          workflowStatus: "published",
          publishedAt: new Date(),
          scenario: JSON.stringify({ topic: "Опубликованная тема" }),
        },
        {
          title: "Ручной черновик не должен попадать в контекст агента",
          slug: manualDraftSlug,
          published: false,
          workflowStatus: "draft",
          automationKey: null,
        },
      ],
    });

    const response = await automationNewsGet(new Request("https://hittabak.ru/api/automation/news", {
      headers: { authorization: `Bearer ${token}` },
    }));
    assert.equal(response.status, 200);
    const payload = await response.json();
    const product = payload.products.find((item: { slug: string }) => item.slug === productId);
    assert.equal(product?.image, "/uploads/news-context-product.webp");

    const draft = payload.recentNews.find((item: { slug: string }) => item.slug === activeDraftSlug);
    assert.equal(draft?.topic, "Проверка совместимости тестового устройства");
    assert.equal(draft?.readerQuestion, "Как проверить совместимость модели?");
    assert.equal(draft?.selectedProduct?.name, "Тестовое устройство для новости");
    assert.ok(payload.recentNews.some((item: { slug: string }) => item.slug === publishedSlug));
    assert.ok(!payload.recentNews.some((item: { slug: string }) => item.slug === manualDraftSlug));
    assert.ok(!("content" in draft));
  } finally {
    await prisma.news.deleteMany({ where: { slug: { in: [activeDraftSlug, publishedSlug, manualDraftSlug] } } });
    await prisma.product.deleteMany({ where: { id: productId } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    if (previous === undefined) delete process.env.NEWS_AUTOMATION_TOKEN;
    else process.env.NEWS_AUTOMATION_TOKEN = previous;
  }
});
