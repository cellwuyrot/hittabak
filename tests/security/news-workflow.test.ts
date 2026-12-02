import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/prisma";
import { signToken } from "../../src/lib/auth";
import { PATCH as adminNewsPatch } from "../../src/app/api/admin/news/route";
import { POST as automationNewsPost } from "../../src/app/api/automation/news/route";

const token = "news-workflow-test-secret-".padEnd(48, "x");

test("editor approval schedules at the next 16:00 Moscow slot and prevents a second post that day", async () => {
  const adminId = `news-editor-${Date.now()}`;
  const firstId = `news-first-${Date.now()}`;
  const secondId = `news-second-${Date.now()}`;
  await prisma.admin.create({
    data: { id: adminId, username: adminId, password: "test-only", role: "admin" },
  });
  const authToken = signToken({ id: adminId, username: adminId, role: "admin" });
  await prisma.news.createMany({
    data: [
      { id: firstId, title: "Первая тестовая новость", slug: `${firstId}-slug` },
      { id: secondId, title: "Вторая тестовая новость", slug: `${secondId}-slug` },
    ],
  });

  try {
    const requestFor = (id: string) => new Request("https://hittabak.ru/api/admin/news", {
      method: "PATCH",
      headers: { authorization: `Bearer ${authToken}`, "content-type": "application/json" },
      body: JSON.stringify({ id, action: "approve" }),
    });
    const response = await adminNewsPatch(requestFor(firstId));
    assert.equal(response.status, 200);
    const approved = await response.json();
    assert.equal(approved.workflowStatus, "approved");

    const dateParts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Moscow",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(approved.scheduledAt));
    const time = Object.fromEntries(dateParts.map((part) => [part.type, part.value]));
    assert.equal(time.hour, "16");
    assert.equal(time.minute, "00");

    const duplicateResponse = await adminNewsPatch(requestFor(secondId));
    assert.equal(duplicateResponse.status, 409);
  } finally {
    await prisma.news.deleteMany({ where: { id: { in: [firstId, secondId] } } });
    await prisma.admin.delete({ where: { id: adminId } });
  }
});

test("automation endpoint stores only an idempotent draft", async () => {
  const previous = process.env.NEWS_AUTOMATION_TOKEN;
  const automationKey = `test:${Date.now()}`;
  let createdNewsId: string | null = null;
  process.env.NEWS_AUTOMATION_TOKEN = token;
  const content = `<h2>Раздел первый</h2>${"<p>Тестовый текст статьи с достаточным содержанием для проверки формы черновика.</p>".repeat(18)}`;
  const request = () => new Request("https://hittabak.ru/api/automation/news", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      action: "create-draft",
      automationKey,
      title: "Тестовый материал для редактора",
      excerpt: "Краткое описание тестового материала для проверки черновика.",
      seoTitle: "Тестовый SEO-заголовок материала",
      metaDescription: "Тестовое описание страницы новостей для проверки сохранения метаданных в базе проекта.",
      content,
      scenario: { topic: "Тест", sections: [], reviewFlags: ["Проверить перед публикацией"] },
      sourceUrls: ["https://example.test/source", "http://insecure.example/source"],
    }),
  });

  try {
    const first = await automationNewsPost(request());
    assert.equal(first.status, 201);
    const firstPayload = await first.json();
    createdNewsId = firstPayload.news.id;
    assert.equal(firstPayload.news.published, false);
    assert.equal(firstPayload.news.workflowStatus, "draft");
    assert.deepEqual(JSON.parse(firstPayload.news.sourceUrls), ["https://example.test/source"]);

    const second = await automationNewsPost(request());
    assert.equal(second.status, 200);
    const secondPayload = await second.json();
    assert.equal(secondPayload.reused, true);
    assert.equal(secondPayload.news.id, firstPayload.news.id);

  } finally {
    if (createdNewsId) await prisma.news.deleteMany({ where: { id: createdNewsId } });
    if (previous === undefined) delete process.env.NEWS_AUTOMATION_TOKEN;
    else process.env.NEWS_AUTOMATION_TOKEN = previous;
  }
});