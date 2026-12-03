const STOP_WORDS = new Set([
  "а", "без", "был", "бы", "вам", "вас", "ведь", "весь", "во", "вот", "все", "всего", "всех",
  "вы", "где", "да", "даже", "для", "до", "его", "ее", "если", "есть", "ещё", "же", "за", "здесь",
  "и", "из", "или", "им", "их", "к", "как", "какая", "какие", "какой", "когда", "кто", "ли", "либо",
  "мне", "могут", "может", "мы", "на", "над", "надо", "наш", "не", "него", "нее", "нет", "ни", "но",
  "ну", "о", "об", "однако", "он", "она", "они", "оно", "от", "очень", "по", "под", "при", "про",
  "раз", "с", "сам", "самый", "свой", "себя", "со", "так", "также", "там", "те", "тем", "то", "того",
  "тоже", "той", "только", "том", "ты", "у", "уже", "хотя", "чего", "чем", "что", "чтобы", "эта",
  "эти", "это", "этот", "я", "the", "and", "for", "from", "how", "into", "that", "this", "with",
]);

export function normalizeNewsText(value) {
  return String(value ?? "")
    .toLocaleLowerCase("ru")
    .replace(/ё/g, "е")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&amp;|&quot;|&#39;|&apos;|&lt;|&gt;/gi, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function parseScenario(item) {
  if (item?.scenario && typeof item.scenario === "object") return item.scenario;
  if (typeof item?.scenario === "string") {
    try {
      const parsed = JSON.parse(item.scenario);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function productTokens(value) {
  return new Set(normalizeNewsText(value).split(" ").filter((word) => word.length >= 3));
}

function topicFields(item) {
  const scenario = parseScenario(item);
  const selectedProductName = scenario.selectedProduct?.name || item?.selectedProduct?.name || "";
  return {
    title: item?.title || "",
    topic: scenario.topic || item?.topic || "",
    focusKeyword: scenario.focusKeyword || item?.focusKeyword || "",
    readerQuestion: scenario.readerQuestion || item?.readerQuestion || "",
    productName: selectedProductName,
  };
}

function topicTokens(item) {
  const fields = topicFields(item);
  const excluded = productTokens(fields.productName);
  const combined = [fields.topic, fields.focusKeyword, fields.readerQuestion, fields.title].join(" ");
  return new Set(normalizeNewsText(combined)
    .split(" ")
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word) && !excluded.has(word)));
}

function tokenSimilarity(left, right) {
  if (!left.size || !right.size) return { jaccard: 0, shared: 0, overlap: 0 };
  let shared = 0;
  for (const token of left) if (right.has(token)) shared++;
  return {
    shared,
    jaccard: shared / (left.size + right.size - shared),
    overlap: shared / Math.min(left.size, right.size),
  };
}

function normalizedKey(value, productName) {
  const product = normalizeNewsText(productName);
  let valueKey = normalizeNewsText(value);
  if (product) valueKey = ` ${valueKey} `.replace(` ${product} `, " ").trim();
  return valueKey;
}

function itemTime(item) {
  const timestamp = item?.publishedAt || item?.createdAt || item?.updatedAt;
  const value = timestamp ? Date.parse(timestamp) : Number.NaN;
  return Number.isFinite(value) ? value : null;
}

export function findTopicDuplicate(candidate, recentItems, options = {}) {
  const now = options.now instanceof Date ? options.now.getTime() : Date.now();
  const lookbackDays = Number(options.lookbackDays ?? 180);
  const threshold = Number(options.topicSimilarityThreshold ?? 0.48);
  const minimumSharedTerms = Number(options.minimumSharedTerms ?? 3);
  const lookbackMs = lookbackDays * 24 * 60 * 60 * 1000;
  const candidateFields = topicFields(candidate);
  const candidateTokens = topicTokens(candidate);
  const candidateQuestion = normalizedKey(candidateFields.readerQuestion, candidateFields.productName);
  const candidateKeyword = normalizedKey(candidateFields.focusKeyword, candidateFields.productName);
  let best = null;

  for (const item of Array.isArray(recentItems) ? recentItems : []) {
    const time = itemTime(item);
    if (time !== null && now - time > lookbackMs) continue;

    const priorFields = topicFields(item);
    const priorQuestion = normalizedKey(priorFields.readerQuestion, priorFields.productName);
    const priorKeyword = normalizedKey(priorFields.focusKeyword, priorFields.productName);
    const similarity = tokenSimilarity(candidateTokens, topicTokens(item));
    const sameQuestion = Boolean(candidateQuestion && priorQuestion && candidateQuestion === priorQuestion);
    const sameKeyword = Boolean(candidateKeyword && priorKeyword && candidateKeyword === priorKeyword);
    const lexicalDuplicate = similarity.shared >= minimumSharedTerms
      && similarity.jaccard >= threshold;
    if (!sameQuestion && !sameKeyword && !lexicalDuplicate) continue;

    const score = sameQuestion ? 1 : sameKeyword ? 0.98 : similarity.jaccard;
    if (!best || score > best.similarity) {
      best = {
        title: item.title || "(без заголовка)",
        slug: item.slug || "",
        similarity: score,
        reason: sameQuestion ? "совпадает вопрос читателя"
          : sameKeyword ? "совпадает ключевой запрос"
            : `совпадает ${similarity.shared} смысловых слов`,
      };
    }
  }
  return best;
}

function plainText(value) {
  return String(value ?? "")
    .replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function wordCount(value) {
  return normalizeNewsText(value).split(" ").filter(Boolean).length;
}

export function articleQualityWarnings(article, quality = {}) {
  const warnings = [];
  const content = String(article?.contentHtml ?? "");
  const paragraphs = [...content.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => plainText(match[1]))
    .filter(Boolean);
  const maxParagraphWords = Number(quality.maxParagraphWords ?? 120);
  const longParagraphs = paragraphs.filter((paragraph) => wordCount(paragraph) > maxParagraphWords).length;
  if (longParagraphs) warnings.push(`Найдены абзацы длиннее ${maxParagraphWords} слов: ${longParagraphs}.`);

  const maxSentenceWords = Number(quality.maxSentenceWords ?? 40);
  const sentences = plainText(content)
    .split(/(?<=[.!?])\s+/u)
    .map((sentence) => normalizeNewsText(sentence))
    .filter((sentence) => wordCount(sentence) >= 8);
  const longSentences = sentences.filter((sentence) => wordCount(sentence) > maxSentenceWords).length;
  if (longSentences) warnings.push(`Найдены слишком длинные предложения (более ${maxSentenceWords} слов): ${longSentences}.`);

  const maxOccurrences = Number(quality.maxRepeatedSentenceCount ?? 1);
  const counts = new Map();
  for (const sentence of sentences) counts.set(sentence, (counts.get(sentence) || 0) + 1);
  const duplicateSentences = [...counts.values()].filter((count) => count > maxOccurrences).length;
  if (duplicateSentences) warnings.push(`Обнаружены дословно повторённые предложения: ${duplicateSentences}.`);

  const headings = [...content.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)]
    .map((match) => normalizeNewsText(plainText(match[1])))
    .filter(Boolean);
  if (new Set(headings).size !== headings.length) warnings.push("Есть повторяющиеся заголовки H2.");

  const seoTitle = String(article?.seoTitle ?? "").trim();
  const metaDescription = String(article?.metaDescription ?? "").trim();
  if (seoTitle.length > 90) warnings.push("SEO-заголовок превышает 90 символов.");
  if (metaDescription.length > 200) warnings.push("Meta description превышает 200 символов.");

  return [...new Set(warnings)];
}
