import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { clientIp, takeRateLimit } from "@/lib/rateLimit";

const MAX_BODY_BYTES = 4 * 1024;
const NAME_RE = /^[a-zA-Zа-яА-ЯёЁ\s-]+$/;

export async function POST(request: NextRequest) {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY_BYTES) return NextResponse.json({ error: "Запрос слишком большой" }, { status: 413 });
  if (!await takeRateLimit(`callback:${clientIp(request)}`, 5, 15 * 60_000)) {
    return NextResponse.json({ error: "Слишком много запросов. Попробуйте позже." }, { status: 429 });
  }

  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) return NextResponse.json({ error: "Запрос слишком большой" }, { status: 413 });
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Некорректные данные" }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  if (!name || name.length > 100 || !NAME_RE.test(name)) {
    return NextResponse.json({ error: "Укажите корректное имя" }, { status: 400 });
  }
  if (phone.length > 32 || !/^[+()\d .-]+$/.test(phone) || phone.replace(/\D/g, "").length < 10) {
    return NextResponse.json({ error: "Укажите корректный номер телефона" }, { status: 400 });
  }

  try {
    await prisma.callbackRequest.create({ data: { name, phone } });
    return NextResponse.json({ success: true }, { status: 201 });
  } catch {
    console.error("Callback request could not be saved");
    return NextResponse.json({ error: "Не удалось сохранить заявку" }, { status: 500 });
  }
}
