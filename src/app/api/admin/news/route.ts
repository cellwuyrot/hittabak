import { authorizeAdmin, adminDenied } from "@/lib/adminAuthorization";
import { prisma } from "@/lib/prisma";
import { slugify } from "@/lib/slugify";
import { sanitizeRichText } from "@/lib/sanitizeRichText";
import { parseNewsSourceUrls } from "@/lib/newsAutomationAuth";
import { moscowCalendarDayBounds, nextMoscowPublicationAt } from "@/lib/newsSchedule";

function stringValue(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback;
}

function safeImageValue(value: unknown): string {
  const image = stringValue(value);
  if (!image || image.startsWith("/") && !image.startsWith("//")) return image;
  try {
    const url = new URL(image);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

async function uniqueSlug(title: string): Promise<string> {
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
  const auth = await authorizeAdmin(request, "content:read");
  if (!auth.ok) return adminDenied(auth);
  const news = await prisma.news.findMany({
    orderBy: [{ createdAt: "desc" }],
  });
  return Response.json(news);
}

export async function POST(request: Request) {
  const auth = await authorizeAdmin(request, "content:write");
  if (!auth.ok) return adminDenied(auth);

  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Некорректный JSON" }, { status: 400 });
  }

  const title = stringValue(body.title);
  if (!title) return Response.json({ error: "Укажите заголовок" }, { status: 400 });

  const published = Boolean(body.published);
  const news = await prisma.news.create({
    data: {
      title: title.slice(0, 180),
      slug: await uniqueSlug(title),
      excerpt: stringValue(body.excerpt).slice(0, 600),
      content: sanitizeRichText(stringValue(body.content)),
      image: safeImageValue(body.image),
      type: body.type === "delivery" ? "delivery" : "article",
      published,
      workflowStatus: published ? "published" : "draft",
      publishedAt: published ? new Date() : null,
      seoTitle: stringValue(body.seoTitle).slice(0, 90),
      metaDescription: stringValue(body.metaDescription).slice(0, 200),
      scenario: stringValue(body.scenario).slice(0, 16000),
      sourceUrls: JSON.stringify(parseNewsSourceUrls(body.sourceUrls)),
    },
  });
  return Response.json(news, { status: 201 });
}

export async function PUT(request: Request) {
  const auth = await authorizeAdmin(request, "content:write");
  if (!auth.ok) return adminDenied(auth);

  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Некорректный JSON" }, { status: 400 });
  }

  const id = stringValue(body.id);
  if (!id) return Response.json({ error: "Укажите id" }, { status: 400 });
  const existing = await prisma.news.findUnique({ where: { id } });
  if (!existing) return Response.json({ error: "Новость не найдена" }, { status: 404 });

  const published = typeof body.published === "boolean" ? body.published : existing.published;
  const wasPublished = existing.published;
  const workflowStatus = published
    ? "published"
    : existing.workflowStatus === "published"
      ? "draft"
      : existing.workflowStatus;

  const news = await prisma.news.update({
    where: { id },
    data: {
      title: stringValue(body.title, existing.title).slice(0, 180),
      excerpt: stringValue(body.excerpt, existing.excerpt).slice(0, 600),
      content: body.content === undefined
        ? existing.content
        : sanitizeRichText(stringValue(body.content)),
      image: body.image === undefined ? existing.image : safeImageValue(body.image),
      type: body.type === "delivery" ? "delivery" : body.type === "article" ? "article" : existing.type,
      published,
      workflowStatus,
      publishedAt: published ? existing.publishedAt ?? new Date() : wasPublished ? null : existing.publishedAt,
      scheduledAt: workflowStatus === "draft" ? null : existing.scheduledAt,
      seoTitle: body.seoTitle === undefined ? existing.seoTitle : stringValue(body.seoTitle).slice(0, 90),
      metaDescription: body.metaDescription === undefined
        ? existing.metaDescription
        : stringValue(body.metaDescription).slice(0, 200),
      scenario: body.scenario === undefined ? existing.scenario : stringValue(body.scenario).slice(0, 16000),
      sourceUrls: body.sourceUrls === undefined
        ? existing.sourceUrls
        : JSON.stringify(parseNewsSourceUrls(body.sourceUrls)),
    },
  });
  return Response.json(news);
}

export async function PATCH(request: Request) {
  const auth = await authorizeAdmin(request, "content:write");
  if (!auth.ok) return adminDenied(auth);

  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Некорректный JSON" }, { status: 400 });
  }

  const id = stringValue(body.id);
  const action = stringValue(body.action);
  if (!id || !["approve", "return-to-draft"].includes(action)) {
    return Response.json({ error: "Некорректное действие" }, { status: 400 });
  }

  const existing = await prisma.news.findUnique({ where: { id }, select: { id: true, published: true } });
  if (!existing) return Response.json({ error: "Новость не найдена" }, { status: 404 });
  if (existing.published) return Response.json({ error: "Опубликованную новость нельзя поставить в очередь" }, { status: 409 });

  if (action === "return-to-draft") {
    const news = await prisma.news.update({
      where: { id },
      data: { workflowStatus: "draft", scheduledAt: null },
    });
    return Response.json(news);
  }

  const scheduledAt = nextMoscowPublicationAt();
  const { start, end } = moscowCalendarDayBounds(scheduledAt);
  const alreadyScheduled = await prisma.news.findFirst({
    where: {
      id: { not: id },
      published: false,
      workflowStatus: "approved",
      scheduledAt: { gte: start, lt: end },
    },
    select: { id: true },
  });
  if (alreadyScheduled) {
    return Response.json(
      { error: "На эту дату уже есть одобренная публикация. Сначала перенесите её в черновики." },
      { status: 409 },
    );
  }

  const news = await prisma.news.update({
    where: { id },
    data: { workflowStatus: "approved", scheduledAt },
  });
  return Response.json({ ...news, publishTimeZone: "Europe/Moscow" });
}

export async function DELETE(request: Request) {
  const auth = await authorizeAdmin(request, "content:delete");
  if (!auth.ok) return adminDenied(auth);

  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Некорректный JSON" }, { status: 400 });
  }
  const id = stringValue(body.id);
  if (!id) return Response.json({ error: "Укажите id" }, { status: 400 });

  await prisma.news.delete({ where: { id } });
  return Response.json({ ok: true });
}