import { authorizeAdmin, adminDenied } from "@/lib/adminAuthorization";
import { prisma } from "@/lib/prisma";
import { getMailSettings } from "@/lib/mailSettings";
import { sendOrderCompletionEmail } from "@/lib/mail";

export async function GET(request: Request) {
  const auth = await authorizeAdmin(request, "personal:read");
  if (!auth.ok) return adminDenied(auth);
  const orders = await prisma.order.findMany({
    include: { user: { select: { email: true, name: true } }, items: { include: { product: true } } },
    orderBy: { createdAt: "desc" },
  });
  return Response.json(orders);
}

export async function PUT(request: Request) {
  const auth = await authorizeAdmin(request, "personal:write");
  if (!auth.ok) return adminDenied(auth);
  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Некорректные данные" }, { status: 400 });
  }

  const { id, status, adminNote } = body;
  if (typeof id !== "string" || !id.trim()) return Response.json({ error: "Укажите id" }, { status: 400 });
  if (status === undefined && adminNote === undefined) {
    return Response.json({ error: "Нет данных для обновления" }, { status: 400 });
  }
  if (status !== undefined && (typeof status !== "string" || !status.trim())) {
    return Response.json({ error: "Некорректный статус" }, { status: 400 });
  }
  if (adminNote !== undefined && typeof adminNote !== "string") {
    return Response.json({ error: "Некорректная заметка" }, { status: 400 });
  }
  if (typeof adminNote === "string" && adminNote.length > 5000) {
    return Response.json({ error: "Заметка не должна превышать 5000 символов" }, { status: 400 });
  }

  const existing = await prisma.order.findUnique({
    where: { id: id.trim() },
    include: {
      user: { select: { email: true, name: true } },
      items: { include: { product: { select: { name: true, slug: true } } } },
    },
  });
  if (!existing) return Response.json({ error: "Заказ не найден" }, { status: 404 });

  const nextStatus = status === undefined ? existing.status : status.trim();
  const statusChanged = status !== undefined && existing.status !== nextStatus;
  let statusTransitionApplied = false;
  let order: Awaited<ReturnType<typeof prisma.order.update>> = existing;
  if (statusChanged) {
    const change = await prisma.order.updateMany({
      where: { id: existing.id, status: existing.status },
      data: {
        status: nextStatus,
        ...(adminNote !== undefined ? { adminNote: adminNote.trim() } : {}),
      },
    });
    statusTransitionApplied = change.count === 1;
    if (!statusTransitionApplied && adminNote !== undefined) {
      await prisma.order.update({ where: { id: existing.id }, data: { adminNote: adminNote.trim() } });
    }
    const latest = await prisma.order.findUnique({ where: { id: existing.id } });
    if (!latest) return Response.json({ error: "Заказ не найден" }, { status: 404 });
    order = latest;
  } else {
    order = await prisma.order.update({
      where: { id: existing.id },
      data: {
        ...(status !== undefined ? { status: nextStatus } : {}),
        ...(adminNote !== undefined ? { adminNote: adminNote.trim() } : {}),
      },
    });
  }

  let emailNotification: { status: "sent" | "failed" | "skipped"; reason?: string } | undefined;
  const completionStatuses = new Set(["done", "completed", "delivered"]);
  if (statusTransitionApplied && completionStatuses.has(nextStatus)) {
    const settings = await getMailSettings();
    if (!settings.autoReplyOnOrderCompletion) {
      emailNotification = { status: "skipped", reason: "disabled" };
    } else if (!existing.user.email) {
      emailNotification = { status: "skipped", reason: "missing_email" };
    } else {
      const result = await sendOrderCompletionEmail(
        existing.user.email,
        existing.user.name || existing.name,
        existing.id,
        existing.items.map((item) => ({ name: item.product.name, slug: item.product.slug })),
      );
      emailNotification = result.success ? { status: "sent" } : { status: "failed" };
    }
  }

  return Response.json({
    ...order,
    ...(emailNotification ? { emailNotification } : {}),
  });
}

export async function DELETE(request: Request) {
  const auth = await authorizeAdmin(request, "personal:delete");
  if (!auth.ok) return adminDenied(auth);
  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Некорректные данные" }, { status: 400 });
  }
  const id = body.id;
  if (typeof id !== "string" || !id.trim()) return Response.json({ error: "Укажите id" }, { status: 400 });
  const order = await prisma.order.findUnique({ where: { id: id.trim() } });
  if (!order) return Response.json({ error: "Заказ не найден" }, { status: 404 });
  if (order.status !== "cancelled" && order.status !== "delivered") {
    return Response.json({ error: "Удалять можно только отменённые или завершённые заказы" }, { status: 400 });
  }
  await prisma.order.delete({ where: { id: order.id } });
  return Response.json({ success: true });
}
