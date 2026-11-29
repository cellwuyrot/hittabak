import { randomInt, createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { sendVerificationCode } from "@/lib/mail";
import { getSiteSettings } from "@/lib/siteSettings";
import { clientIp, takeRateLimit } from "@/lib/rateLimit";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const emailHash = (value: string) => createHash("sha256").update(value).digest("hex");

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await req.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 }); }

  const settings = await getSiteSettings();
  if (settings.disableCheckoutEmailVerification) {
    return NextResponse.json({ success: true, verificationDisabled: true });
  }
  if (typeof body.email !== "string") {
    return NextResponse.json({ error: "Укажите корректный email" }, { status: 400 });
  }
  const email = body.email.trim().toLowerCase();
  if (email.length > 254 || !EMAIL_RE.test(email)) {
    return NextResponse.json({ error: "Укажите корректный email" }, { status: 400 });
  }

  const ip = clientIp(req);
  if (!await takeRateLimit(`checkout-code-ip:${ip}`, 10, 15 * 60_000)
    || !await takeRateLimit(`checkout-code-pair:${ip}:${emailHash(email)}`, 3, 15 * 60_000)) {
    return NextResponse.json({ error: "Слишком много запросов. Попробуйте позже." }, { status: 429 });
  }

  const code = randomInt(100000, 1000000).toString();
  const record = await prisma.emailVerification.create({
    data: {
      email,
      purpose: "checkout",
      codeHash: await bcrypt.hash(code, 10),
      expiresAt: new Date(Date.now() + 10 * 60_000),
    },
  });

  const result = await sendVerificationCode(email, code);
  if (!result.success) {
    await prisma.emailVerification.delete({ where: { id: record.id } }).catch(() => undefined);
    return NextResponse.json({ error: "Не удалось отправить код. Попробуйте позже." }, { status: 503 });
  }
  return NextResponse.json({ success: true });
}
