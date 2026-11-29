import { authorizeAdmin, adminDenied } from "@/lib/adminAuthorization";
import { prisma } from "@/lib/prisma";
import { emptySellerProfile, SELLER_PROFILE_FIELDS, validateSellerProfile } from "@/lib/sellerProfileValidation";
import type { SellerProfileField } from "@/lib/sellerProfileValidation";

export async function GET(request: Request) {
  const auth = await authorizeAdmin(request, "settings:manage");
  if (!auth.ok) return adminDenied(auth);

  const settings = await prisma.sellerProfile.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default", ...emptySellerProfile() },
    select: Object.fromEntries(SELLER_PROFILE_FIELDS.map((field) => [field, true])) as Record<SellerProfileField, true>,
  });

  return Response.json(settings);
}

export async function PUT(request: Request) {
  const auth = await authorizeAdmin(request, "settings:manage");
  if (!auth.ok) return adminDenied(auth);

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 16_384) return Response.json({ error: "Запрос слишком большой" }, { status: 413 });

  let body: unknown;
  try {
    const text = await request.text();
    if (Buffer.byteLength(text, "utf8") > 16_384) {
      return Response.json({ error: "Запрос слишком большой" }, { status: 413 });
    }
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "Некорректный JSON" }, { status: 400 });
  }

  const data = validateSellerProfile(body);
  if (!data) return Response.json({ error: "Проверьте реквизиты и формат полей" }, { status: 400 });

  const settings = await prisma.sellerProfile.upsert({
    where: { id: "default" },
    update: data,
    create: { id: "default", ...data },
    select: Object.fromEntries(SELLER_PROFILE_FIELDS.map((field) => [field, true])) as Record<SellerProfileField, true>,
  });

  return Response.json({ success: true, seller: settings });
}
