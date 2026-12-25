import { authorizeAdmin, adminDenied } from "@/lib/adminAuthorization";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const auth = await authorizeAdmin(request, "settings:manage");
  if (!auth.ok) return adminDenied(auth);

  const settings = await prisma.siteSettings.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" },
  });

  return Response.json(settings);
}

export async function PUT(request: Request) {
  const auth = await authorizeAdmin(request, "settings:manage");
  if (!auth.ok) return adminDenied(auth);

  const { disableUserEmailVerification, disableCheckoutEmailVerification, managerTelegram } = await request.json();
  const username = typeof managerTelegram === "string"
    ? managerTelegram.trim().replace(/^(?:https:\/\/t\.me\/|@)/i, "").replace(/\/$/, "")
    : undefined;
  if (managerTelegram !== undefined && (username === undefined || (username !== "" && !/^[a-z0-9_]{5,32}$/i.test(username)))) {
    return Response.json({ error: "Ошибка: укажите @username или ссылку https://t.me/username" }, { status: 400 });
  }

  const settings = await prisma.siteSettings.upsert({
    where: { id: "default" },
    update: {
      ...(username !== undefined ? { managerTelegram: username } : {}),
      disableUserEmailVerification: Boolean(disableUserEmailVerification),
      disableCheckoutEmailVerification: Boolean(disableCheckoutEmailVerification),
    },
    create: {
      id: "default",
      ...(username !== undefined ? { managerTelegram: username } : {}),
      disableUserEmailVerification: Boolean(disableUserEmailVerification),
      disableCheckoutEmailVerification: Boolean(disableCheckoutEmailVerification),
    },
  });

  return Response.json({ success: true, settings });
}
