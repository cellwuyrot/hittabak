import { authorizeAdmin, adminDenied } from "@/lib/adminAuthorization";
import { getMailTransportStatus, sendCustomEmail } from "@/lib/mail";
import { getMailSettings, getMailAttachmentList, MAIL_FONT_FAMILIES, normalizeMailFontFamily, normalizeMailFontSize } from "@/lib/mailSettings";
import { prisma } from "@/lib/prisma";

const MAX_REQUEST_BYTES = 16_384;

function responseData(settings: Awaited<ReturnType<typeof getMailSettings>>) {
  return {
    autoReplyOnOrderCompletion: settings.autoReplyOnOrderCompletion,
    fontFamily: normalizeMailFontFamily(settings.fontFamily),
    fontSize: normalizeMailFontSize(settings.fontSize),
    storeName: settings.storeName,
    emailSubject: settings.emailSubject,
    emailHeading: settings.emailHeading,
    emailIntro: settings.emailIntro,
    emailSignature: settings.emailSignature,
    attachments: getMailAttachmentList(settings.attachmentsJson),
    ...getMailTransportStatus(),
  };
}

export async function GET(request: Request) {
  const auth = await authorizeAdmin(request, "settings:manage");
  if (!auth.ok) return adminDenied(auth);

  const settings = await getMailSettings();
  return Response.json(responseData(settings));
}

export async function PUT(request: Request) {
  const auth = await authorizeAdmin(request, "settings:manage");
  if (!auth.ok) return adminDenied(auth);

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_REQUEST_BYTES) return Response.json({ error: "Запрос слишком большой" }, { status: 413 });

  let body: Record<string, unknown>;
  try {
    const text = await request.text();
    if (Buffer.byteLength(text, "utf8") > MAX_REQUEST_BYTES) return Response.json({ error: "Запрос слишком большой" }, { status: 413 });
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return Response.json({ error: "Некорректные данные" }, { status: 400 });
    body = parsed as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Некорректные данные" }, { status: 400 });
  }

  const current = await getMailSettings();
  if (body.autoReplyOnOrderCompletion !== undefined && typeof body.autoReplyOnOrderCompletion !== "boolean") {
    return Response.json({ error: "Некорректное состояние автоответчика" }, { status: 400 });
  }
  const textFields = [
    ["storeName", 100],
    ["emailSubject", 200],
    ["emailHeading", 200],
    ["emailIntro", 2000],
    ["emailSignature", 1500],
  ] as const;
  for (const [field, maxLength] of textFields) {
    if (body[field] !== undefined && (typeof body[field] !== "string" || body[field].length > maxLength)) {
      return Response.json({ error: `Проверьте поле «${field}» (максимум ${maxLength} символов)` }, { status: 400 });
    }
    if (["storeName", "emailSubject", "emailHeading"].includes(field) && typeof body[field] === "string" && !body[field].trim()) {
      return Response.json({ error: `Поле «${field}» не должно быть пустым` }, { status: 400 });
    }
  }
  if (body.fontFamily !== undefined && (typeof body.fontFamily !== "string" || !MAIL_FONT_FAMILIES.includes(body.fontFamily as (typeof MAIL_FONT_FAMILIES)[number]))) {
    return Response.json({ error: "Выбран неподдерживаемый шрифт" }, { status: 400 });
  }
  if (body.fontSize !== undefined && (typeof body.fontSize !== "number" || !Number.isInteger(body.fontSize) || body.fontSize < 12 || body.fontSize > 20)) {
    return Response.json({ error: "Размер шрифта должен быть от 12 до 20 пикселей" }, { status: 400 });
  }

  const data = {
    autoReplyOnOrderCompletion: typeof body.autoReplyOnOrderCompletion === "boolean" ? body.autoReplyOnOrderCompletion : current.autoReplyOnOrderCompletion,
    fontFamily: body.fontFamily === undefined ? current.fontFamily : normalizeMailFontFamily(body.fontFamily),
    fontSize: body.fontSize === undefined ? current.fontSize : normalizeMailFontSize(body.fontSize),
    storeName: body.storeName === undefined ? current.storeName : String(body.storeName).trim(),
    emailSubject: body.emailSubject === undefined ? current.emailSubject : String(body.emailSubject).trim(),
    emailHeading: body.emailHeading === undefined ? current.emailHeading : String(body.emailHeading).trim(),
    emailIntro: body.emailIntro === undefined ? current.emailIntro : String(body.emailIntro).trim(),
    emailSignature: body.emailSignature === undefined ? current.emailSignature : String(body.emailSignature).trim(),
  };

  const settings = await prisma.mailSettings.upsert({
    where: { id: "default" },
    update: data,
    create: { id: "default", ...data },
  });
  return Response.json({ success: true, ...responseData(settings) });
}

export async function POST(request: Request) {
  const auth = await authorizeAdmin(request, "settings:manage");
  if (!auth.ok) return adminDenied(auth);

  const maxSendRequestBytes = 48 * 1024;
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > maxSendRequestBytes) return Response.json({ error: "Запрос слишком большой" }, { status: 413 });
  let body: Record<string, unknown>;
  try {
    const text = await request.text();
    if (Buffer.byteLength(text, "utf8") > maxSendRequestBytes) return Response.json({ error: "Запрос слишком большой" }, { status: 413 });
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return Response.json({ error: "Некорректные данные" }, { status: 400 });
    body = parsed as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Некорректные данные" }, { status: 400 });
  }

  const action = body.action;
  const to = typeof body.to === "string" ? body.to.trim() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || /[\r\n]/.test(to)) {
    return Response.json({ error: "Укажите корректный email получателя" }, { status: 400 });
  }

  let subject: string;
  let message: string;
  if (action === "test") {
    subject = "Проверка оформления почты магазина";
    message = "Это проверочное письмо из панели администратора.\n\nЕсли вы получили его, подключение почтового сервиса, оформление и вложения работают.";
  } else if (action === "send") {
    subject = typeof body.subject === "string" ? body.subject.trim() : "";
    message = typeof body.message === "string" ? body.message.trim() : "";
    if (!subject || subject.length > 200 || !message || message.length > 10_000) {
      return Response.json({ error: "Тема обязательна (до 200 символов), текст письма — до 10 000 символов" }, { status: 400 });
    }
  } else {
    return Response.json({ error: "Неизвестное действие" }, { status: 400 });
  }

  const result = await sendCustomEmail(to, subject, message);
  if (!result.success) return Response.json({ error: "Почтовый сервис не смог отправить письмо. Проверьте подключение и файлы-вложения." }, { status: 502 });
  return Response.json({ success: true, id: result.id });
}
