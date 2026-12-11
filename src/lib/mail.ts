import { prisma } from "@/lib/prisma";
import { getMailSettings, normalizeMailFontFamily, normalizeMailFontSize } from "@/lib/mailSettings";
import { loadMailAttachmentContents, type MailAttachmentContent } from "@/lib/mailAttachments";

const TIMEOUT_MS = Math.max(1, Math.min(Number(process.env.SMTP_TIMEOUT_MS || 8_000), 30_000));
export function escapeHtml(value: unknown): string { return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!)); }
function validEmail(value: string) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && !/[\r\n]/.test(value); }
function validPhone(value: string) { return /^[+()\d .-]{3,32}$/.test(value); }
function config() {
  const endpoint = process.env.SMTP_API_URL; const key = process.env.SMTP_API_KEY; const from = process.env.SMTP_FROM_EMAIL;
  if (!endpoint || !key || !from) return null;
  try {
    const url = new URL(endpoint);
    const localHttp = process.env.NODE_ENV !== "production" && process.env.ALLOW_INSECURE_LOCAL_SMTP === "true" && ["localhost", "127.0.0.1"].includes(url.hostname);
    if (url.protocol !== "https:" && !localHttp) return null;
    return { endpoint: url.toString().replace(/\/$/, ""), key, from };
  } catch {
    return null;
  }
}
interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  attachments?: MailAttachmentContent[];
}
export async function sendEmail({ to, subject, html, attachments = [] }: SendEmailOptions): Promise<{ success: boolean; id?: string; error?: string }> {
  const cfg = config();
  if (!cfg || !validEmail(to)) return { success: false, error: "Mail transport unavailable" };
  const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${cfg.endpoint}/api/emails`, { method: "POST", signal: controller.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.key}` },
      body: JSON.stringify({
        from_email: cfg.from,
        to,
        subject: String(subject).replace(/[\r\n]/g, " ").slice(0, 200),
        html,
        ...(attachments.length ? {
          attachments: attachments.map((attachment) => ({
            filename: attachment.filename,
            content: attachment.content.toString("base64"),
            content_type: attachment.contentType,
          })),
        } : {}),
      }) });
    if (!res.ok) { console.error("Mail transport failed", { status: res.status }); return { success: false, error: "Mail transport failed" }; }
    const data = await res.json().catch(() => ({})); return { success: true, id: typeof data.id === "string" ? data.id : undefined };
  } catch (error) { console.error("Mail transport failed", { reason: error instanceof DOMException && error.name === "AbortError" ? "timeout" : "network" }); return { success: false, error: "Mail transport failed" }; }
  finally { clearTimeout(timeout); }
}
export async function sendAdminNotification(subject: string, html: string) {
  const email = process.env.ADMIN_EMAIL; return email ? sendEmail({ to: email, subject, html }) : { success: false, error: "Mail transport unavailable" };
}

export function getMailTransportStatus() {
  let configured = false;
  try {
    configured = Boolean(config());
  } catch {
    configured = false;
  }
  return {
    configured,
    senderEmail: process.env.SMTP_FROM_EMAIL?.trim() || "",
    adminNotificationEmail: process.env.ADMIN_EMAIL?.trim() || "",
  };
}

export interface CompletedOrderProduct {
  name: string;
  slug?: string;
}

function publicBaseUrl() {
  const configuredUrl = process.env.NEXT_PUBLIC_BASE_URL || process.env.APP_ORIGIN || "https://hittabak.ru";
  try {
    const parsed = new URL(configuredUrl);
    if (parsed.protocol !== "https:" && !(process.env.NODE_ENV !== "production" && parsed.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsed.hostname))) {
      return "https://hittabak.ru";
    }
    return parsed.origin;
  } catch {
    return "https://hittabak.ru";
  }
}

function applyMailPlaceholders(value: string, values: Record<string, string>) {
  return Object.entries(values).reduce((result, [key, replacement]) => result.replaceAll(`{{${key}}}`, replacement), value);
}

function renderMailText(value: string) {
  return escapeHtml(value).replace(/\r?\n/g, "<br>");
}

async function getMailPresentation() {
  const settings = await getMailSettings();
  const seller = await prisma.sellerProfile.findUnique({
    where: { id: "default" },
    select: {
      sellerName: true,
      operatorName: true,
      sellerInn: true,
      sellerOgrn: true,
      sellerKpp: true,
      sellerEmail: true,
      sellerPhone: true,
      sellerWorkingHours: true,
      sellerSupportEmail: true,
      sellerSupportPhone: true,
      sellerPostalAddress: true,
      sellerLegalAddress: true,
    },
  });
  const storeName = settings.storeName || seller?.sellerName || "hittabak";
  const signature = settings.emailSignature.replaceAll("{{storeName}}", storeName);
  const signatureLines = [
    signature,
    storeName,
    seller?.sellerName && seller.sellerName !== storeName ? seller.sellerName : undefined,
    seller?.operatorName ? `Оператор: ${seller.operatorName}` : undefined,
    seller?.sellerInn ? `ИНН: ${seller.sellerInn}` : undefined,
    seller?.sellerOgrn ? `ОГРН/ОГРНИП: ${seller.sellerOgrn}` : undefined,
    seller?.sellerKpp ? `КПП: ${seller.sellerKpp}` : undefined,
    seller?.sellerSupportEmail || seller?.sellerEmail,
    seller?.sellerSupportPhone || seller?.sellerPhone,
    seller?.sellerPostalAddress || seller?.sellerLegalAddress,
    seller?.sellerWorkingHours ? `Часы работы: ${seller.sellerWorkingHours}` : undefined,
  ].filter((line): line is string => typeof line === "string" && Boolean(line.trim()));
  const attachments = await loadMailAttachmentContents(settings.attachmentsJson);
  return {
    settings,
    attachments,
    fontFamily: normalizeMailFontFamily(settings.fontFamily),
    fontSize: normalizeMailFontSize(settings.fontSize),
    storeName,
    signatureHtml: signatureLines.map(renderMailText).map((line) => `<div>${line}</div>`).join(""),
  };
}

function wrapBrandedEmail(content: string, presentation: Awaited<ReturnType<typeof getMailPresentation>>) {
  return `<div style="font-family:${escapeHtml(presentation.fontFamily)};font-size:${presentation.fontSize}px;line-height:1.6;color:#242424;max-width:640px;margin:0 auto;padding:24px;">
    <div style="font-size:20px;font-weight:700;margin-bottom:20px;">${escapeHtml(presentation.storeName)}</div>
    ${content}
    <div style="border-top:1px solid #e5e5e5;margin-top:28px;padding-top:16px;color:#555;">${presentation.signatureHtml}</div>
  </div>`;
}

export async function sendOrderCompletionEmail(
  email: string,
  name: string,
  orderId: string,
  products: CompletedOrderProduct[] = [],
) {
  if (!validEmail(email)) return { success: false, error: "Invalid recipient" };

  try {
    const presentation = await getMailPresentation();
    const baseUrl = publicBaseUrl();
    const orderNumber = orderId.slice(0, 8).toUpperCase();
    const safeName = name.trim() || "покупатель";
    const productLinks = products
      .filter((product) => typeof product.slug === "string" && product.slug.trim())
      .slice(0, 20)
      .map((product) => {
        const href = `${baseUrl}/product/${encodeURIComponent(product.slug!)}`;
        return `<li><a href="${escapeHtml(href)}">${escapeHtml(product.name || "Товар")}</a> — <a href="${escapeHtml(href)}">оставить отзыв</a></li>`;
      })
      .join("");
    const reviewSection = productLinks
      ? `<p>Будем благодарны, если вы поделитесь впечатлениями о покупке:</p><ul>${productLinks}</ul>`
      : `<p>Вы можете оставить отзыв о покупке и поделиться впечатлениями — будем вам благодарны.</p><p><a href="${escapeHtml(`${baseUrl}/catalog`)}">Перейти в каталог товаров</a></p>`;
    const values = { name: safeName, orderNumber, storeName: presentation.storeName };
    const subject = applyMailPlaceholders(presentation.settings.emailSubject, values);
    const heading = applyMailPlaceholders(presentation.settings.emailHeading, values);
    const intro = applyMailPlaceholders(presentation.settings.emailIntro, values);
    const content = `<h1 style="font-size:1.65em;line-height:1.25;margin:0 0 18px;">${escapeHtml(heading)}</h1>
      <p>Здравствуйте, ${escapeHtml(safeName)}.</p>
      <p>${renderMailText(intro)}</p>
      <p>Ваш заказ <strong>№${escapeHtml(orderNumber)}</strong> завершён.</p>
      ${reviewSection}`;

    return sendEmail({
      to: email,
      subject,
      html: wrapBrandedEmail(content, presentation),
      attachments: presentation.attachments,
    });
  } catch {
    console.error("Order completion email preparation failed");
    return { success: false, error: "Mail preparation failed" };
  }
}

export async function sendCustomEmail(email: string, subject: string, message: string) {
  if (!validEmail(email)) return { success: false, error: "Invalid recipient" };
  const safeSubject = subject.trim().replace(/[\r\n]/g, " ").slice(0, 200);
  if (!safeSubject || !message.trim()) return { success: false, error: "Subject and message are required" };
  try {
    const presentation = await getMailPresentation();
    const body = message.trim().split(/\r?\n{2,}/).map((paragraph) => `<p>${renderMailText(paragraph)}</p>`).join("");
    return sendEmail({
      to: email,
      subject: safeSubject,
      html: wrapBrandedEmail(body, presentation),
      attachments: presentation.attachments,
    });
  } catch {
    console.error("Custom email preparation failed");
    return { success: false, error: "Mail preparation failed" };
  }
}

export async function sendVerificationCode(email: string, code: string) {
  return sendEmail({ to: email, subject: "Код подтверждения — hittabak", html: `<div><h1>hittabak</h1><p>Ваш код подтверждения:</p><strong>${escapeHtml(code)}</strong><p>Код действителен 10 минут. Если вы не запрашивали код, проигнорируйте письмо.</p></div>` });
}
export async function sendPasswordResetEmail(email: string, resetUrl: string) {
  const parsed = new URL(resetUrl); const trusted = new URL(process.env.APP_ORIGIN || "https://invalid.local");
  if (parsed.origin !== trusted.origin) return { success: false, error: "Invalid reset URL" };
  return sendEmail({ to: email, subject: "Восстановление пароля — hittabak", html: `<div><h1>hittabak</h1><p>Для смены пароля откройте ссылку:</p><p><a href="${escapeHtml(parsed.toString())}">Восстановить пароль</a></p><p>Если вы не запрашивали сброс, проигнорируйте письмо.</p></div>` });
}
export async function sendNewInquiryNotification(inquiry: { name:string; email:string; phone:string; items:string; total:number; address:string; comment:string; preferredContact:string; deliveryMethod:string }) {
  let items: unknown[] = []; try { const parsed = JSON.parse(inquiry.items || "[]"); if (Array.isArray(parsed)) items = parsed; } catch {}
  const itemsHtml = items.map((raw) => { const item = raw as Record<string, unknown>; return `<li>${escapeHtml(item.productName || item.name || "Товар")} × ${escapeHtml(item.quantity || 1)}</li>`; }).join("");
  const email = validEmail(inquiry.email) ? `<a href="mailto:${escapeHtml(inquiry.email)}">${escapeHtml(inquiry.email)}</a>` : escapeHtml(inquiry.email);
  const phone = validPhone(inquiry.phone) ? `<a href="tel:${escapeHtml(inquiry.phone)}">${escapeHtml(inquiry.phone)}</a>` : escapeHtml(inquiry.phone);
  return sendAdminNotification(`Новая заявка — hittabak`, `<div><h2>Новая заявка на сайте hittabak</h2><p>Имя: ${escapeHtml(inquiry.name)}</p><p>Email: ${email}</p><p>Телефон: ${phone}</p><p>Адрес: ${escapeHtml(inquiry.address)}</p><p>Комментарий: ${escapeHtml(inquiry.comment)}</p><p>Сумма: ${escapeHtml(inquiry.total)} ₽</p><ul>${itemsHtml}</ul></div>`);
}
export async function sendStatusUpdateNotification(email:string, name:string, status:string, inquiryId:string) {
  const labels: Record<string,string> = { new:"Новая", processing:"В обработке", confirmed:"Подтверждена", shipped:"Отправлена", delivered:"Доставлена", done:"Завершена", completed:"Завершена", cancelled:"Отменена" };
  return sendEmail({ to: email, subject: "Статус заявки обновлён — hittabak", html: `<div><p>Здравствуйте, ${escapeHtml(name)}!</p><p>Статус заявки <strong>#${escapeHtml(inquiryId.slice(0,8))}</strong>: ${escapeHtml(labels[status] || status)}</p></div>` });
}

export async function sendQuickOrderNotification(order: { name: string; email: string; phone: string; productName: string; quantity: number }) {
  const email = validEmail(order.email)
    ? `<a href="mailto:${escapeHtml(order.email)}">${escapeHtml(order.email)}</a>`
    : escapeHtml(order.email);
  const phone = validPhone(order.phone)
    ? `<a href="tel:${escapeHtml(order.phone)}">${escapeHtml(order.phone)}</a>`
    : escapeHtml(order.phone);
  return sendAdminNotification(
    "Новая заявка — быстрый заказ hittabak",
    `<div><h2>Новая заявка «Купить в 1 клик»</h2><p>Имя: ${escapeHtml(order.name)}</p><p>Email: ${email}</p><p>Телефон: ${phone}</p><p>Товар: ${escapeHtml(order.productName)}</p><p>Количество: ${escapeHtml(order.quantity)}</p></div>`,
  );
}
