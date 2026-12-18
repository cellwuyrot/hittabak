import { NextRequest, NextResponse } from "next/server";
import { deliverContactNotification } from "@/lib/contactNotification";
import { prisma } from "@/lib/prisma";
import { clientIp, takeRateLimit } from "@/lib/rateLimit";

const MAX_BODY = 16 * 1024;
const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function field(body: Record<string, unknown>, name: string, max: number, required = false) {
  const value = body[name];
  if (value === undefined && !required) return "";
  if (typeof value !== "string") throw new Error(name);
  const trimmed = value.trim();
  if ((required && !trimmed) || trimmed.length > max) throw new Error(name);
  return trimmed;
}

export async function POST(req: NextRequest) {
  if (Number(req.headers.get("content-length") || 0) > MAX_BODY) {
    return NextResponse.json({ error: "Запрос слишком большой" }, { status: 413 });
  }
  if (!await takeRateLimit(`contact:${clientIp(req)}`, 5, 15 * 60_000)) {
    return NextResponse.json({ error: "Слишком много запросов. Попробуйте позже." }, { status: 429 });
  }

  let body: Record<string, unknown>;
  try {
    const text = await req.text();
    if (Buffer.byteLength(text) > MAX_BODY) {
      return NextResponse.json({ error: "Запрос слишком большой" }, { status: 413 });
    }
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("body");
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Некорректные данные" }, { status: 400 });
  }

  try {
    const email = field(body, "email", 254, true).toLowerCase();
    if (!emailRe.test(email)) throw new Error("email");

    if (body.action === "subscribe") {
      if (body.consent !== true) throw new Error("consent");
      await prisma.newsletterSubscriber.upsert({ where: { email }, update: {}, create: { email } });
      return NextResponse.json({ ok: true });
    }

    const retentionDays = Number(process.env.CONTACT_RETENTION_DAYS);
    if (!Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > 3650) {
      console.error("Owner configuration error: CONTACT_RETENTION_DAYS is required");
      return NextResponse.json({ error: "Форма временно недоступна" }, { status: 503 });
    }

    const name = field(body, "name", 100, true);
    const phone = field(body, "phone", 32);
    const subject = field(body, "subject", 150);
    const message = field(body, "message", 4000, true);
    const contact = await prisma.contactMessage.create({
      data: { name, email, phone, subject, message, status: "mail-pending", retentionUntil: new Date(Date.now() + retentionDays * 86400_000) },
    });

    try {
      if (!await deliverContactNotification(contact)) {
        console.error("Contact email was not sent", { contactId: contact.id });
      }
    } catch {
      console.error("Contact notification could not be completed", { contactId: contact.id });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof Error && ["name", "email", "phone", "subject", "message", "consent"].includes(error.message)) {
      return NextResponse.json({ error: "Проверьте заполнение полей" }, { status: 400 });
    }
    console.error("Contact request failed");
    return NextResponse.json({ error: "Не удалось сохранить данные" }, { status: 500 });
  }
}
