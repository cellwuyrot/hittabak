import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendNewInquiryNotification } from "@/lib/mail";
import { getSiteSettings } from "@/lib/siteSettings";
import { clientIp, takeRateLimit } from "@/lib/rateLimit";

const MAX_BODY_BYTES = 32 * 1024;
const CONTACT_METHODS = ["phone", "telegram", "whatsapp", "email"] as const;
const DELIVERY_METHODS = ["cdek", "russian_post", "pickup"] as const;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NAME_RE = /^[a-zA-Zа-яА-ЯёЁ\s-]+$/;
const proofHash = (value: string) => createHash("sha256").update(value).digest("hex");

type IncomingItem = { productId: string; quantity: number; isPack: boolean };

export async function POST(req: NextRequest) {
  const contentLength = Number(req.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY_BYTES) return NextResponse.json({ error: "Запрос слишком большой" }, { status: 413 });
  if (!await takeRateLimit(`checkout-inquiry:${clientIp(req)}`, 5, 15 * 60_000)) {
    return NextResponse.json({ error: "Слишком много заявок. Попробуйте позже." }, { status: 429 });
  }

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) return NextResponse.json({ error: "Запрос слишком большой" }, { status: 413 });
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Некорректные данные" }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const comment = typeof body.comment === "string" ? body.comment.trim() : "";
  const preferredContact = body.preferredContact;
  const deliveryMethod = body.deliveryMethod;
  const address = typeof body.address === "string" ? body.address.trim() : "";
  const itemsInput = body.items;

  if (!name || name.length > 100 || !NAME_RE.test(name)) {
    return NextResponse.json({ error: "Имя должно содержать только буквы и дефис" }, { status: 400 });
  }
  if (email.length > 254 || !EMAIL_RE.test(email)) return NextResponse.json({ error: "Укажите корректный email" }, { status: 400 });
  if (!/^\+7/.test(phone) || phone.replace(/\D/g, "").length !== 11 || phone.length > 32) {
    return NextResponse.json({ error: "Телефон должен начинаться с +7 и содержать 11 цифр" }, { status: 400 });
  }
  if (!Array.isArray(itemsInput) || itemsInput.length < 1 || itemsInput.length > 30) {
    return NextResponse.json({ error: "Корзина пуста или содержит слишком много позиций" }, { status: 400 });
  }
  if (!(CONTACT_METHODS as readonly unknown[]).includes(preferredContact)) {
    return NextResponse.json({ error: "Выберите предпочитаемый способ связи" }, { status: 400 });
  }
  if (!(DELIVERY_METHODS as readonly unknown[]).includes(deliveryMethod)) {
    return NextResponse.json({ error: "Выберите способ доставки" }, { status: 400 });
  }
  if (deliveryMethod !== "pickup" && address.length < 10) {
    return NextResponse.json({ error: "Укажите полный адрес доставки" }, { status: 400 });
  }
  if (address.length > 500 || comment.length > 2000) {
    return NextResponse.json({ error: "Адрес или комментарий слишком длинный" }, { status: 400 });
  }

  const items: IncomingItem[] = [];
  for (const rawItem of itemsInput) {
    if (!rawItem || typeof rawItem !== "object") return NextResponse.json({ error: "Некорректная позиция корзины" }, { status: 400 });
    const item = rawItem as Record<string, unknown>;
    if (typeof item.productId !== "string" || !item.productId.trim() || item.productId.length > 64
      || !Number.isInteger(item.quantity) || Number(item.quantity) < 1 || Number(item.quantity) > 10_000
      || (item.isPack !== undefined && typeof item.isPack !== "boolean")) {
      return NextResponse.json({ error: "Некорректная позиция корзины" }, { status: 400 });
    }
    items.push({ productId: item.productId, quantity: Number(item.quantity), isPack: item.isPack === true });
  }

  const settings = await getSiteSettings();
  let verificationId: string | null = null;
  if (!settings.disableCheckoutEmailVerification) {
    if (typeof body.checkoutProof !== "string" || body.checkoutProof.length < 32 || body.checkoutProof.length > 256) {
      return NextResponse.json({ error: "Подтвердите email" }, { status: 400 });
    }
    const verification = await prisma.emailVerification.findFirst({
      where: {
        email,
        purpose: "checkout",
        proofHash: proofHash(body.checkoutProof),
        verifiedAt: { not: null },
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });
    if (!verification) return NextResponse.json({ error: "Подтверждение email истекло. Подтвердите адрес повторно." }, { status: 400 });
    verificationId = verification.id;
  }

  const products = await prisma.product.findMany({
    where: { id: { in: [...new Set(items.map((item) => item.productId))] } },
    select: { id: true, name: true, price: true, inStock: true, packSize: true },
  });
  const productById = new Map(products.map((product) => [product.id, product]));
  const snapshot: Array<{
    productId: string;
    productName: string;
    quantity: number;
    price: number;
    isPack: boolean;
  }> = [];
  let total = 0;
  for (const item of items) {
    const product = productById.get(item.productId);
    if (!product) return NextResponse.json({ error: "Один из товаров больше не доступен" }, { status: 409 });
    if (product.inStock < item.quantity) return NextResponse.json({ error: `Недостаточно товара «${product.name}» в наличии` }, { status: 409 });
    if (item.isPack && (!product.packSize || product.packSize <= 1 || item.quantity % product.packSize !== 0)) {
      return NextResponse.json({ error: `Некорректное количество упаковок для «${product.name}»` }, { status: 400 });
    }
    const lineTotal = Math.round(product.price * item.quantity * (item.isPack ? 0.9 : 1));
    total += lineTotal;
    snapshot.push({
      productId: product.id,
      productName: product.name,
      quantity: item.quantity,
      price: product.price,
      isPack: item.isPack,
    });
  }

  try {
    const inquiry = await prisma.$transaction(async (tx) => {
      if (verificationId) {
        const consumed = await tx.emailVerification.updateMany({
          where: { id: verificationId, email, purpose: "checkout", consumedAt: null, expiresAt: { gt: new Date() } },
          data: { consumedAt: new Date() },
        });
        if (consumed.count !== 1) throw new Error("EMAIL_PROOF_ALREADY_USED");
      }
      return tx.inquiry.create({
        data: {
          name,
          email,
          phone,
          items: JSON.stringify(snapshot),
          comment,
          preferredContact: String(preferredContact),
          deliveryMethod: String(deliveryMethod),
          address,
          total,
          emailVerified: !settings.disableCheckoutEmailVerification,
        },
      });
    });

    sendNewInquiryNotification({
      name, email, phone, items: JSON.stringify(snapshot), total, address, comment,
      preferredContact: String(preferredContact), deliveryMethod: String(deliveryMethod),
    }).catch(() => console.error("New inquiry notification failed"));

    return NextResponse.json({ success: true, inquiryId: inquiry.id }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "EMAIL_PROOF_ALREADY_USED") {
      return NextResponse.json({ error: "Подтверждение email уже использовано. Подтвердите адрес повторно." }, { status: 400 });
    }
    console.error("Inquiry could not be saved");
    return NextResponse.json({ error: "Не удалось сохранить заявку. Попробуйте позже." }, { status: 500 });
  }
}
