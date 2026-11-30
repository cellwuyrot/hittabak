import { authorizeAdmin, adminDenied } from "@/lib/adminAuthorization";
import { prisma } from "@/lib/prisma";
import { SELLER_PROFILE_FIELDS, validateSellerProfile } from "@/lib/sellerProfileValidation";
import type { SellerProfileField } from "@/lib/sellerProfileValidation";

const CORE_FIELDS = SELLER_PROFILE_FIELDS.filter((field) => field !== "sellerRegion" && field !== "sellerOkved");
const CORE_SELECT = Object.fromEntries(CORE_FIELDS.map((field) => [field, true])) as Record<Exclude<SellerProfileField, "sellerRegion" | "sellerOkved">, true>;

export async function GET(request: Request) {
  const auth = await authorizeAdmin(request, "settings:manage");
  if (!auth.ok) return adminDenied(auth);

  const [settings, businessDetails] = await Promise.all([
    prisma.sellerProfile.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default" },
      select: CORE_SELECT,
    }),
    prisma.sellerProfileExtra.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default" },
      select: { sellerRegion: true, sellerOkved: true },
    }),
  ]);

  return Response.json({ ...settings, ...businessDetails });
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

  const { sellerRegion, sellerOkved, ...coreData } = data;
  const [settings, businessDetails] = await Promise.all([
    prisma.sellerProfile.upsert({
      where: { id: "default" },
      update: { ...coreData, sellerPhone: "", sellerSupportPhone: "" },
      create: { id: "default", ...coreData, sellerPhone: "", sellerSupportPhone: "" },
      select: CORE_SELECT,
    }),
    prisma.sellerProfileExtra.upsert({
      where: { id: "default" },
      update: { sellerRegion, sellerOkved },
      create: { id: "default", sellerRegion, sellerOkved },
      select: { sellerRegion: true, sellerOkved: true },
    }),
  ]);

  return Response.json({ success: true, seller: { ...settings, ...businessDetails } });
}
