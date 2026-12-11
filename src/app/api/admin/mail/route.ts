import { authorizeAdmin, adminDenied } from "@/lib/adminAuthorization";
import { getMailTransportStatus } from "@/lib/mail";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const auth = await authorizeAdmin(request, "settings:manage");
  if (!auth.ok) return adminDenied(auth);

  const settings = await prisma.mailSettings.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" },
  });

  return Response.json({
    autoReplyOnOrderCompletion: settings.autoReplyOnOrderCompletion,
    ...getMailTransportStatus(),
  });
}

export async function PUT(request: Request) {
  const auth = await authorizeAdmin(request, "settings:manage");
  if (!auth.ok) return adminDenied(auth);

  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Некорректные данные" }, { status: 400 });
  }

  if (typeof body.autoReplyOnOrderCompletion !== "boolean") {
    return Response.json({ error: "Укажите состояние автоответчика" }, { status: 400 });
  }

  const settings = await prisma.mailSettings.upsert({
    where: { id: "default" },
    update: { autoReplyOnOrderCompletion: body.autoReplyOnOrderCompletion },
    create: {
      id: "default",
      autoReplyOnOrderCompletion: body.autoReplyOnOrderCompletion,
    },
  });

  return Response.json({
    success: true,
    autoReplyOnOrderCompletion: settings.autoReplyOnOrderCompletion,
    ...getMailTransportStatus(),
  });
}
