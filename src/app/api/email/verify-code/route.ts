import { randomBytes, createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { getSiteSettings } from "@/lib/siteSettings";
import { clientIp, takeRateLimit } from "@/lib/rateLimit";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await req.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 }); }

  const settings = await getSiteSettings();
  if (settings.disableCheckoutEmailVerification) {
    return NextResponse.json({ success: true, verified: true, verificationDisabled: true });
  }
  if (typeof body.email !== "string" || typeof body.code !== "string") {
    return NextResponse.json({ error: "Email и код обязательны" }, { status: 400 });
  }
  const email = body.email.trim().toLowerCase();
  const code = body.code.trim();
  if (email.length > 254 || !EMAIL_RE.test(email) || !/^\d{6}$/.test(code)) {
    return NextResponse.json({ error: "Неверный код подтверждения" }, { status: 400 });
  }
  if (!await takeRateLimit(`checkout-code-verify:${clientIp(req)}:${hash(email)}`, 10, 15 * 60_000)) {
    return NextResponse.json({ error: "Слишком много попыток. Запросите новый код позже." }, { status: 429 });
  }

  const now = new Date();
  const verification = await prisma.emailVerification.findFirst({
    where: { email, purpose: "checkout", consumedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (!verification || !verification.codeHash || verification.expiresAt <= now || verification.attempts >= 5 || verification.verifiedAt) {
    return NextResponse.json({ error: "Неверный или истёкший код подтверждения" }, { status: 400 });
  }

  if (!(await bcrypt.compare(code, verification.codeHash))) {
    await prisma.emailVerification.updateMany({
      where: { id: verification.id, consumedAt: null, verifiedAt: null, attempts: { lt: 5 } },
      data: { attempts: { increment: 1 } },
    });
    return NextResponse.json({ error: "Неверный код подтверждения" }, { status: 400 });
  }

  const checkoutProof = randomBytes(32).toString("base64url");
  const updated = await prisma.emailVerification.updateMany({
    where: {
      id: verification.id,
      consumedAt: null,
      verifiedAt: null,
      expiresAt: { gt: now },
      attempts: { lt: 5 },
    },
    data: {
      verifiedAt: now,
      proofHash: hash(checkoutProof),
      expiresAt: new Date(Date.now() + 5 * 60_000),
    },
  });
  if (updated.count !== 1) {
    return NextResponse.json({ error: "Код уже использован. Запросите новый." }, { status: 400 });
  }
  return NextResponse.json({ success: true, verified: true, checkoutProof });
}
