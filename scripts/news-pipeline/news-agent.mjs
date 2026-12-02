#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.join(SCRIPT_DIR, "news-agent.config.json");

function loadEnvFile() {
  const envPath = path.join(SCRIPT_DIR, ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match || process.env[match[1]] !== undefined) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[match[1]] = value.replace(/\\n/g, "\n");
  }
}

function readJson(filePath, fallback = null) {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function log(message) {
  const line = `[${new Date().toISOString()}] ${message}`;
  console.log(line);
  try {
    fs.appendFileSync(path.join(SCRIPT_DIR, "news-agent.log"), `${line}\n`, "utf8");
  } catch {
    // Logging must not prevent a draft from being generated.
  }
}

function getDateParts(date, timeZone) {
  const values = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      calendar: "iso8601",
      numberingSystem: "latn",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date).map((part) => [part.type, part.value]),
  );
  return values;
}

function localDateKey(date, timeZone) {
  const p = getDateParts(date, timeZone);
  return `${p.year}-${p.month}-${p.day}`;
}

function parseModelJson(content) {
  const cleaned = content.trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    const first = cleaned.indexOf("{");
    const last = cleaned.lastIndexOf("}");
    if (first >= 0 && last > first) return JSON.parse(cleaned.slice(first, last + 1));
    throw new Error("Qwen ответил невалидным JSON.");
  }
}

function countWords(value) {
  return value.replace(/<[^>]*>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").trim().split(/\s+/).filter(Boolean).length;
}

function plainText(value) {
  return value
    .replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function articleValidationErrors(article, scenario, context, config) {
  const errors = [];
  if (!article || typeof article !== "object") return ["Модель не вернула объект статьи."];
  const content = typeof article.contentHtml === "string" ? article.contentHtml : "";
  const words = countWords(content);
  const h2Count = (content.match(/<h2(?:\s|>)/gi) || []).length;
  if (typeof article.title !== "string" || article.title.trim().length < 18 || article.title.length > 100) {
    errors.push("Заголовок: 18–100 символов, конкретный и без обещаний результата.");
  }
  if (typeof article.excerpt !== "string" || article.excerpt.trim().length < 80 || article.excerpt.length > 350) {
    errors.push("Анонс: 80–350 символов, кратко отвечает на поисковый запрос.");
  }
  if (!content || /<h1(?:\s|>)/i.test(content)) errors.push("В contentHtml не должно быть H1; нужен только один H1 на странице.");
  if (/<img\b/i.test(content)) errors.push("Не вставляйте изображения в текст: обложку выбирают из каталога отдельно.");
  if (h2Count < config.article.minH2) errors.push(`Нужно не менее ${config.article.minH2} смысловых H2-разделов.`);
  if (!/вопрос.{0,8}ответ|faq/i.test(plainText(content))) errors.push("В финале статьи должен быть блок «Вопрос — ответ» (FAQ).");
  if (words < config.article.minWords || words > config.article.maxWords) {
    errors.push(`Объём должен быть ${config.article.minWords}–${config.article.maxWords} слов; сейчас ${words}.`);
  }
  if (!Array.isArray(scenario.sections) || scenario.sections.length < config.article.minH2) {
    errors.push("Сценарий должен содержать несколько смысловых разделов.");
  }
  if (!Array.isArray(scenario.faqQuestions) || scenario.faqQuestions.length < 3) {
    errors.push("Добавьте минимум три вопроса для FAQ в сценарии.");
  }
  if (typeof article.seoTitle !== "string" || article.seoTitle.trim().length < 20 || article.seoTitle.length > 70) {
    errors.push("SEO-заголовок должен быть естественным и длиной 20–70 символов.");
  }
  if (typeof article.metaDescription !== "string" || article.metaDescription.trim().length < 100 || article.metaDescription.length > 200) {
    errors.push("Meta description должен быть длиной 100–200 символов.");
  }
  if (typeof article.coverImage !== "string") errors.push("coverImage должен быть строкой или пустой строкой.");

  const allowedHrefs = new Set((context.internalLinks || []).map((link) => link.href));
  const allowedImages = new Set((context.internalLinks || []).map((link) => link.image).filter(Boolean));
  const sourceUrls = Array.isArray(scenario.sourceUrls) ? scenario.sourceUrls : [];
  const allowedSources = new Set(sourceUrls);
  const hrefs = [...content.matchAll(/<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>/gi)]
    .map((match) => match[1] || match[2] || match[3] || "");
  if (hrefs.length > 8) errors.push("Не перегружайте статью ссылками: максимум восемь.");
  for (const href of hrefs) {
    if (href.startsWith("/") && !href.startsWith("//")) {
      if (!allowedHrefs.has(href) && !href.startsWith("/news/")) errors.push(`Внутренняя ссылка отсутствует в актуальной карте сайта: ${href}`);
      continue;
    }
    try {
      const url = new URL(href);
      if (url.protocol !== "https:" || !allowedSources.has(url.href)) {
        errors.push(`Внешняя ссылка не входит в список разрешённых источников: ${href}`);
      }
    } catch {
      errors.push(`Недопустимая ссылка: ${href}`);
    }
  }
  if (article.coverImage && !allowedImages.has(article.coverImage)) {
    errors.push("Обложка должна быть выбрана из актуальных изображений карточек каталога или оставлена пустой.");
  }
  return [...new Set(errors)];
}

function chatEndpoint(baseUrl) {
  const base = baseUrl.replace(/\/+$/, "");
  return base.endsWith("/chat/completions") ? base : `${base}/chat/completions`;
}

async function callQwen(messages, config) {
  const baseUrl = process.env.QWEN_BASE_URL || config.qwen.baseUrl;
  const model = process.env.QWEN_MODEL || config.qwen.model;
  if (!baseUrl || !model) throw new Error("Настройте QWEN_BASE_URL и QWEN_MODEL в .env.");

  const headers = { "Content-Type": "application/json" };
  const apiKey = process.env.QWEN_API_KEY?.trim();
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const response = await fetch(chatEndpoint(baseUrl), {
    method: "POST",
    headers,
    signal: AbortSignal.timeout(config.qwen.timeoutMs),
    body: JSON.stringify({
      model,
      messages,
      temperature: config.qwen.temperature,
      max_tokens: config.qwen.maxTokens,
    }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Qwen API вернул HTTP ${response.status}: ${JSON.stringify(payload).slice(0, 700)}`);
  const content = payload?.choices?.[0]?.message?.content;
  const textContent = Array.isArray(content)
    ? content.map((part) => typeof part?.text === "string" ? part.text : "").join("\n")
    : content;
  if (typeof textContent !== "string" || !textContent.trim()) throw new Error("Qwen вернул пустой ответ.");
  return parseModelJson(textContent);
}

async function siteRequest(config, method, body) {
  const endpoint = process.env.NEWS_AGENT_API_URL || config.site.apiUrl;
  const token = process.env.NEWS_AUTOMATION_TOKEN?.trim();
  if (!endpoint || !token || token.length < 32) {
    throw new Error("Задайте NEWS_AGENT_API_URL и NEWS_AUTOMATION_TOKEN. Токен должен быть длиной не менее 32 символов.");
  }
  const response = await fetch(endpoint, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(config.site.timeoutMs),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`Сайт вернул HTTP ${response.status}: ${result.error || JSON.stringify(result).slice(0, 700)}`);
  }
  return result;
}

async function fetchTrustedSources(urls, allowedUrls, config) {
  const allowlist = new Set(allowedUrls);
  const output = [];
  for (const rawUrl of urls.slice(0, config.article.maxSources)) {
    const url = new URL(rawUrl);
    if (url.protocol !== "https:" || !allowlist.has(url.href)) {
      throw new Error(`Источник не разрешён в NEWS_AGENT_SOURCE_ALLOWLIST: ${rawUrl}`);
    }
    try {
      const response = await fetch(url, {
        redirect: "error",
        signal: AbortSignal.timeout(config.qwen.sourceTimeoutMs),
        headers: { "User-Agent": "HittabakEditorialAgent/1.0" },
      });
      const contentType = response.headers.get("content-type") || "";
      if (!response.ok || !(contentType.includes("text/html") || contentType.includes("text/plain"))) {
        log(`Источник пропущен (${response.status}, ${contentType}): ${url.href}`);
        continue;
      }
      const raw = (await response.text()).slice(0, 400000);
      const excerpt = plainText(raw).slice(0, config.article.sourceExcerptChars);
      if (excerpt) output.push({ url: url.href, excerpt });
    } catch (error) {
      log(`Не удалось загрузить разрешённый источник ${url.href}: ${error.message}`);
    }
  }
  return output;
}

function compactContext(context, timeZone, today) {
  return {
    date: today,
    timeZone,
    baseUrl: context.baseUrl,
    products: (context.products || []).slice(0, 20).map((product) => ({
      name: product.name,
      slug: product.slug,
      brand: product.brand,
      type: product.productType,
      category: product.category,
      compatibility: product.compatibility,
      flavor: product.flavorProfile,
      strength: product.strength,
      format: product.productFormat,
      availability: product.availabilityText,
      description: (product.description || "").slice(0, 500),
      updatedAt: product.updatedAt,
    })),
    recentNews: (context.recentNews || []).map(({ title, slug, publishedAt }) => ({ title, slug, publishedAt })),
    internalLinks: context.internalLinks || [],
    trustedSources: context.trustedSources || [],
  };
}

function validateScenario(scenario, context) {
  if (!scenario || typeof scenario !== "object") throw new Error("Planner не вернул объект сценария.");
  const requiredStrings = ["topic", "focusKeyword", "searchIntent", "readerQuestion", "opening", "conclusion"];
  for (const key of requiredStrings) {
    if (typeof scenario[key] !== "string" || !scenario[key].trim()) throw new Error(`В сценарии отсутствует поле ${key}.`);
  }
  if (!Array.isArray(scenario.sections) || scenario.sections.length < 3 || scenario.sections.length > 8) {
    throw new Error("Сценарий должен содержать 3–8 разделов.");
  }
  if (!Array.isArray(scenario.faqQuestions) || scenario.faqQuestions.length < 3 || scenario.faqQuestions.length > 6) {
    throw new Error("В сценарии требуется 3–6 вопросов для FAQ.");
  }
  if (scenario.internalLinks !== undefined && !Array.isArray(scenario.internalLinks)) {
    throw new Error("internalLinks в сценарии должен быть массивом.");
  }
  if (scenario.sourceUrls !== undefined && !Array.isArray(scenario.sourceUrls)) {
    throw new Error("sourceUrls в сценарии должен быть массивом.");
  }
  const allowed = new Set((context.internalLinks || []).map((link) => link.href));
  for (const item of scenario.internalLinks || []) {
    if (!allowed.has(item.href)) throw new Error(`Planner предложил внутреннюю ссылку вне актуальной карты: ${item.href}`);
  }
  const trusted = new Set(context.trustedSources || []);
  for (const source of scenario.sourceUrls || []) {
    if (!trusted.has(source)) throw new Error(`Planner предложил источник вне списка разрешённых: ${source}`);
  }
  scenario.sourceUrls = [...new Set(scenario.sourceUrls || [])];
  return scenario;
}

function systemPrompt(config) {
  return [
    "Ты — редактор информационных статей интернет-магазина Hittabak.",
    "Пиши по-русски, спокойно, конкретно и без рекламного восторга. Не копируй формулировки других сайтов.",
    "Сначала отвечай на вопрос читателя, затем объясняй контекст и практические критерии; не заполняй объём повторами.",
    "Не выдумывай цены, наличие, свойства товара, совместимость, статистику, цитаты, нормы закона, медицинские эффекты или гарантии безопасности.",
    "Используй факты каталога и переданные выдержки источников. Если доказательств не хватает, вынеси вопрос в claimsToVerify / reviewFlags, а не утверждай его как факт.",
    "Не поощряй употребление никотина, не обращайся к несовершеннолетним, не описывай продукт как безопасный или полезный.",
    "Любые внутренние ссылки и обложки выбирай только из переданного контекста. Не создавай внешние URL самостоятельно.",
    "Верни только JSON, без markdown-ограждений и пояснений.",
    `Сценарий и статья должны следовать редакционной схеме: ${config.editorialScenario.join(" → ")}.`,
  ].join("\n");
}

async function generateDraft(config, { dryRun }) {
  const timeZone = process.env.NEWS_AGENT_TIME_ZONE || config.timeZone || "Europe/Moscow";
  try {
    new Intl.DateTimeFormat("en", { timeZone });
  } catch {
    throw new Error(`Некорректный часовой пояс: ${timeZone}`);
  }

  const today = localDateKey(new Date(), timeZone);
  const rawContext = await siteRequest(config, "GET");
  const context = compactContext(rawContext, timeZone, today);
  const system = systemPrompt(config);

  log(`Подготовка контекста: ${context.products.length} товаров, ${context.recentNews.length} последних статей.`);
  const scenario = validateScenario(await callQwen([
    { role: "system", content: `${system}\nТы выполняешь этап планирования, не пишешь статью.` },
    {
      role: "user",
      content: [
        "Составь сценарий одной новой статьи для сегодняшнего дня.",
        "Выбери конкретный поисковый вопрос, которого нет среди недавних публикаций.",
        "Если среди недавно обновлённых товаров есть подходящий инфоповод, используй его без заявления о новинке, если дата обновления не подтверждает новизну.",
        "План должен вести от вопроса/ситуации читателя к объяснению, проверяемым критериям, практическим шагам и краткому выводу.",
        "Заложи 3–6 вопросов FAQ. Ссылки должны быть только на точные href из internalLinks; внешние источники — только из trustedSources.",
        "Верни JSON со схемой: {topic, focusKeyword, searchIntent, readerQuestion, workingTitle, opening, sections:[{heading,purpose,keyPoints}], internalLinks:[{href,label,anchorText,reason}], faqQuestions, conclusion, sourceUrls, claimsToVerify, reviewFlags}.",
        "Контекст:",
        JSON.stringify(context),
        "Редакционные идеи (это только подсказки, а не проверенные факты):",
        JSON.stringify(config.topicCandidates || []),
      ].join("\n"),
    },
  ], config), context);

  const sourceExcerpts = await fetchTrustedSources(
    scenario.sourceUrls || [],
    context.trustedSources || [],
    config,
  );
  const writerInput = {
    date: today,
    scenario,
    products: context.products,
    internalLinks: context.internalLinks,
    recentNews: context.recentNews,
    sources: sourceExcerpts,
    writingRules: {
      minWords: config.article.minWords,
      maxWords: config.article.maxWords,
      targetWords: config.article.targetWords,
      htmlTags: ["p", "h2", "h3", "strong", "em", "ul", "ol", "li", "a", "br", "blockquote"],
      titleRule: "один H1 формируется сайтом; в contentHtml теги H1 не писать",
      faqRule: "последний смысловой раздел — FAQ с вопросами и краткими ответами",
      linksRule: "внутренние ссылки ставь только по делу, без навязчивого призыва к покупке",
      sourcesRule: "не приписывай источнику факты, которых нет в переданной выдержке",
      citationRule: "если использован переданный источник, поставь естественную ссылку на него в тексте; не создавай раздел со ссылками, если источников нет",
    },
  };

  let article;
  let errors = [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    article = await callQwen([
      { role: "system", content: `${system}\nТы выполняешь этап написания и самопроверки готовой статьи.` },
      {
        role: "user",
        content: [
          "Напиши статью по утверждённому сценарию. Верни только JSON:",
          "{title, excerpt, seoTitle, metaDescription, contentHtml, coverImage, sourceUrls, reviewFlags}.",
          "Сценарий, факты и требования:",
          JSON.stringify(writerInput),
          ...(errors.length ? [`Исправь проблемы предыдущей версии: ${errors.join(" | ")}`] : []),
        ].join("\n"),
      },
    ], config);
    errors = articleValidationErrors(article, scenario, context, config);
    if (!errors.length) break;
    log(`Самопроверка версии ${attempt}: ${errors.slice(0, 4).join(" | ")}`);
  }
  if (errors.length) throw new Error(`Статья не прошла самопроверку: ${errors.join(" | ")}`);

  const reviewFlags = [
    ...(Array.isArray(article.reviewFlags) ? article.reviewFlags.filter((item) => typeof item === "string") : []),
    ...(scenario.claimsToVerify || []).map((item) => `Проверить утверждение: ${item}`),
    ...(sourceExcerpts.length ? [] : ["Источники не предоставлены: редактору нужно проверить факты, правовые и технические утверждения."]),
  ];
  const scenarioForReview = {
    ...scenario,
    reviewFlags: [...new Set(reviewFlags)],
    sourceFetchSummary: sourceExcerpts.map((item) => ({ url: item.url, excerptLoaded: Boolean(item.excerpt) })),
  };
  const automationKey = `${today}:hittabak-news`;
  const draft = {
    action: "create-draft",
    automationKey,
    title: article.title.trim(),
    excerpt: article.excerpt.trim(),
    seoTitle: article.seoTitle.trim(),
    metaDescription: article.metaDescription.trim(),
    content: article.contentHtml,
    image: article.coverImage || "",
    sourceUrls: scenario.sourceUrls || [],
    scenario: scenarioForReview,
  };

  if (dryRun) {
    const outputDirectory = path.join(SCRIPT_DIR, "out");
    fs.mkdirSync(outputDirectory, { recursive: true });
    const previewPath = path.join(outputDirectory, `draft-${today}.json`);
    fs.writeFileSync(previewPath, `${JSON.stringify(draft, null, 2)}\n`, "utf8");
    log(`Проверка завершена без публикации. Превью: ${previewPath}`);
    return { previewPath, title: draft.title, reviewFlags };
  }

  const result = await siteRequest(config, "POST", draft);
  log(result.reused
    ? `Черновик на ${today} уже существует: ${result.news?.title || draft.title}`
    : `Черновик сохранён для проверки: ${result.news?.title || draft.title}`);
  if (reviewFlags.length) log(`Редактору переданы проверки: ${reviewFlags.join(" | ")}`);
  return result;
}

async function publishApproved(config) {
  const result = await siteRequest(config, "POST", { action: "publish-approved" });
  if (result.published) {
    log(`Одобренная статья опубликована: ${result.title} (${result.slug})`);
  } else {
    log(`Публикация пропущена: ${result.reason || "на сегодня нет одобренного материала"}`);
  }
  return result;
}

function printHelp() {
  console.log([
    "Использование:",
    "  node scripts/news-pipeline/news-agent.mjs --draft [--dry-run]",
    "  node scripts/news-pipeline/news-agent.mjs --publish-approved",
    "  node scripts/news-pipeline/news-agent.mjs --validate",
  ].join("\n"));
}

async function main() {
  loadEnvFile();
  const config = readJson(CONFIG_PATH);
  if (!config) throw new Error(`Не найден конфиг ${CONFIG_PATH}`);
  const args = new Set(process.argv.slice(2));
  if (args.has("--help") || args.size === 0) return printHelp();
  if (args.has("--validate")) {
    const timezone = process.env.NEWS_AGENT_TIME_ZONE || config.timeZone || "Europe/Moscow";
    new Intl.DateTimeFormat("en", { timeZone: timezone });
    log(`Конфигурация прочитана; часовой пояс ${timezone}; API ${process.env.NEWS_AGENT_API_URL || config.site.apiUrl}.`);
    return;
  }
  if (args.has("--draft")) return generateDraft(config, { dryRun: args.has("--dry-run") });
  if (args.has("--publish-approved")) return publishApproved(config);
  printHelp();
  process.exitCode = 2;
}

main().catch((error) => {
  log(`ОШИБКА: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});