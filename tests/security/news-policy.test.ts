import test from "node:test";
import assert from "node:assert/strict";
import { resolveProductCardImage } from "../../scripts/news-pipeline/news-catalog.mjs";
import { articleQualityWarnings, findTopicDuplicate } from "../../scripts/news-pipeline/news-policy.mjs";

const now = new Date("2026-12-03T12:00:00.000Z");

const recentCompatibilityArticle = {
  title: "Как проверить совместимость lil SOLID DUAL с расходниками",
  slug: "lil-solid-dual-compatibility",
  createdAt: "2026-12-02T10:00:00.000Z",
  topic: "Проверка совместимости расходников для lil SOLID DUAL",
  focusKeyword: "совместимость lil SOLID DUAL",
  readerQuestion: "Как проверить совместимость расходников для lil SOLID DUAL?",
  selectedProduct: { name: "lil SOLID DUAL" },
};

test("topic dedupe catches paraphrases of a recent reader question", () => {
  const duplicate = findTopicDuplicate({
    title: "Как сверить совместимость устройства и стиков",
    topic: "Сверка расходников для lil SOLID DUAL",
    focusKeyword: "совместимость lil SOLID DUAL",
    readerQuestion: "Как проверить совместимость расходников для lil SOLID DUAL?",
    selectedProduct: { name: "lil SOLID DUAL" },
  }, [recentCompatibilityArticle], { now, lookbackDays: 180, minimumSharedTerms: 3, topicSimilarityThreshold: 0.48 });

  assert.equal(duplicate?.reason, "совпадает вопрос читателя");
  assert.equal(duplicate?.slug, "lil-solid-dual-compatibility");
});

test("topic dedupe allows a different topic about the same product", () => {
  const duplicate = findTopicDuplicate({
    title: "Как ухаживать за устройством lil SOLID DUAL",
    topic: "Ежедневный уход за lil SOLID DUAL",
    focusKeyword: "уход за устройством",
    readerQuestion: "Как очищать устройство по инструкции производителя?",
    selectedProduct: { name: "lil SOLID DUAL" },
  }, [recentCompatibilityArticle], { now, lookbackDays: 180, minimumSharedTerms: 3, topicSimilarityThreshold: 0.48 });

  assert.equal(duplicate, null);
});

test("topic dedupe ignores records older than the configured window", () => {
  const duplicate = findTopicDuplicate({
    title: recentCompatibilityArticle.title,
    topic: recentCompatibilityArticle.topic,
    focusKeyword: recentCompatibilityArticle.focusKeyword,
    readerQuestion: recentCompatibilityArticle.readerQuestion,
    selectedProduct: recentCompatibilityArticle.selectedProduct,
  }, [{ ...recentCompatibilityArticle, createdAt: "2025-01-01T00:00:00.000Z" }], {
    now,
    lookbackDays: 180,
    minimumSharedTerms: 3,
    topicSimilarityThreshold: 0.48,
  });

  assert.equal(duplicate, null);
});

test("selected product resolves its own card image rather than another catalog image", () => {
  const image = resolveProductCardImage(
    { name: "Устройство A", slug: "device-a" },
    [
      { label: "Устройство B", href: "/product/device-b", image: "/uploads/device-b.webp" },
      { label: "Устройство A", href: "/product/device-a", image: "/uploads/device-a.webp" },
    ],
  );

  assert.equal(image, "/uploads/device-a.webp");
});

test("selected product prefers its direct card image and rejects ambiguous fallback matches", () => {
  assert.equal(
    resolveProductCardImage(
      { name: "Устройство A", slug: "device-a", image: "/uploads/direct-a.webp" },
      [{ label: "Устройство A", href: "/product/device-a", image: "/uploads/link-a.webp" }],
    ),
    "/uploads/direct-a.webp",
  );
  assert.equal(
    resolveProductCardImage(
      { name: "Устройство A", slug: "device-a" },
      [
        { label: "A вариант 1", href: "/product/device-a", image: "/uploads/a1.webp" },
        { label: "A вариант 2", href: "/product/device-a", image: "/uploads/a2.webp" },
      ],
    ),
    "",
  );
});

test("editorial quality warnings flag long paragraphs, long sentences and exact repeats", () => {
  const repeatedSentence = `Это предложение состоит из нескольких слов для проверки повтора и качества текста. ${"Дополнительное слово ".repeat(45)}.`;
  const warnings = articleQualityWarnings({
    seoTitle: "Короткий SEO заголовок",
    metaDescription: "Краткое описание",
    contentHtml: `<h2>Проверка</h2><p>${"длинный абзац ".repeat(65)}.</p><p>${repeatedSentence}</p><p>${repeatedSentence}</p>`,
  }, { maxParagraphWords: 120, maxSentenceWords: 40, maxRepeatedSentenceCount: 1 });

  assert.ok(warnings.some((warning) => warning.includes("абзацы длиннее")));
  assert.ok(warnings.some((warning) => warning.includes("предложения")));
  assert.ok(warnings.some((warning) => warning.includes("повторённые предложения")));
});
