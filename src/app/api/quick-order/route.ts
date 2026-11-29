import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { clientIp, takeRateLimit } from "@/lib/rateLimit";
import { sendQuickOrderNotification } from "@/lib/mail";

const MAX_BODY_BYTES = 8 * 1024;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NAME_RE = /^[a-zA-Zа-яА-ЯёЁ\s-]+$/;

export async function POST(req: NextRequest) {
  const contentLength = Number(req.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Запрос слишком большой" }, { status: 413 });
  }
  if (!await takeRateLimit(`quick-order:${clientIp(req)}`, 5, 15 * 60_000)) {
    return NextResponse.json({ error: "Слишком много заявок. Попробуйте позже." }, { status: 429 });
  }

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) {
      return NextResponse.json({ error: "Запрос слишком большой" }, { status: 413 });
    }
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Некорректные данные" }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const productId = typeof body.productId === "string" ? body.productId.trim() : "";
  const quantity = body.quantity === undefined ? 1 : Number(body.quantity);

  if (!name || name.length > 100 || !NAME_RE.test(name)) {
    return NextResponse.json({ error: "Проверьте имя" }, { status: 400 });
  }
  if (!email || email.length > 254 || !EMAIL_RE.test(email) || /[\r\n]/.test(email)) {
    return NextResponse.json({ error: "Укажите корректный email" }, { status: 400 });
  }
  if (!/^\+7/.test(phone) || phone.replace(/\D/g, "").length !== 11 || phone.length > 32) {
    return NextResponse.json({ error: "Телефон должен начинаться с +7 и содержать 11 цифр" }, { status: 400 });
  }
  if (!productId || productId.length > 64 || !Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
    return NextResponse.json({ error: "Некорректный товар или количество" }, { status: 400 });
  }

  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { id: true, name: true, inStock: true },
  });
  if (!product) return NextResponse.json({ error: "Товар не найден" }, { status: 404 });
  if (product.inStock < quantity) return NextResponse.json({ error: "Недостаточно товара в наличии" }, { status: 409 });

  try {
    const order = await prisma.quickOrder.create({
      data: {
        name,
        email,
        phone,
        productId: product.id,
        productName: product.name,
        quantity,
      },
    });

    sendQuickOrderNotification({ name, email, phone, productName: product.name, quantity })
      .catch(() => console.error("Quick order notification failed"));

    return NextResponse.json({ success: true, orderId: order.id }, { status: 201 });
  } catch {
    console.error("Quick order could not be saved");
    return NextResponse.json({ error: "Не удалось сохранить заявку. Попробуйте позже." }, { status: 500 });
  }
}
