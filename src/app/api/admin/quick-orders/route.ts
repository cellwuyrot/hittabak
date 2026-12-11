import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeAdmin, adminDenied } from "@/lib/adminAuthorization";
import { getMailSettings } from "@/lib/mailSettings";
import { sendOrderCompletionEmail } from "@/lib/mail";

export async function GET(request: Request) {
  const auth = await authorizeAdmin(request, "personal:read");
  if (!auth.ok) return adminDenied(auth);
  const orders = await prisma.quickOrder.findMany({ orderBy: { createdAt: "desc" } });
  return NextResponse.json(orders);
}

export async function PATCH(request: Request) {
  const auth = await authorizeAdmin(request, "personal:write");
  if (!auth.ok) return adminDenied(auth);
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "Некорректные данные" }, { status: 400 }); }
  const { id, status, adminNote } = body;
  const allowedStatuses = ["new", "processing", "done", "cancelled"];
  if (typeof id !== "string" || !id.trim()) return NextResponse.json({ error: "Укажите id" }, { status: 400 });
  if (status === undefined && adminNote === undefined) {
    return NextResponse.json({ error: "Нет данных для обновления" }, { status: 400 });
  }
  if (status !== undefined && (typeof status !== "string" || !allowedStatuses.includes(status))) {
    return NextResponse.json({ error: "Некорректный статус" }, { status: 400 });
  }
  if (adminNote !== undefined && typeof adminNote !== "string") {
    return NextResponse.json({ error: "Некорректная заметка" }, { status: 400 });
  }
  if (typeof adminNote === "string" && adminNote.length > 5000) {
    return NextResponse.json({ error: "Заметка слишком длинная" }, { status: 400 });
  }

  try {
    const existing = await prisma.quickOrder.findUnique({ where: { id: id.trim() } });
    if (!existing) return NextResponse.json({ error: "Заявка не найдена" }, { status: 404 });

    const nextStatus = typeof status === "string" ? status : existing.status;
    const statusChanged = typeof status === "string" && existing.status !== nextStatus;
    let statusTransitionApplied = false;
    let updated: Awaited<ReturnType<typeof prisma.quickOrder.update>> = existing;
    if (statusChanged) {
      const change = await prisma.quickOrder.updateMany({
        where: { id: existing.id, status: existing.status },
        data: {
          status: nextStatus,
          ...(typeof adminNote === "string" ? { adminNote: adminNote.trim() } : {}),
        },
      });
      statusTransitionApplied = change.count === 1;
      if (!statusTransitionApplied && typeof adminNote === "string") {
        await prisma.quickOrder.update({ where: { id: existing.id }, data: { adminNote: adminNote.trim() } });
      }
      const latest = await prisma.quickOrder.findUnique({ where: { id: existing.id } });
      if (!latest) return NextResponse.json({ error: "Заявка не найдена" }, { status: 404 });
      updated = latest;
    } else {
      updated = await prisma.quickOrder.update({
        where: { id: existing.id },
        data: {
          ...(typeof status === "string" ? { status: nextStatus } : {}),
          ...(typeof adminNote === "string" ? { adminNote: adminNote.trim() } : {}),
        },
      });
    }

    let emailNotification: { status: "sent" | "failed" | "skipped"; reason?: string } | undefined;
    if (statusTransitionApplied && nextStatus === "done") {
      const settings = await getMailSettings();
      if (!settings.autoReplyOnOrderCompletion) {
        emailNotification = { status: "skipped", reason: "disabled" };
      } else if (!existing.email) {
        emailNotification = { status: "skipped", reason: "missing_email" };
      } else {
        const product = await prisma.product.findUnique({
          where: { id: existing.productId },
          select: { name: true, slug: true },
        });
        const result = await sendOrderCompletionEmail(
          existing.email,
          existing.name,
          existing.id,
          [{ name: product?.name || existing.productName || "Товар", slug: product?.slug }],
        );
        emailNotification = result.success ? { status: "sent" } : { status: "failed" };
      }
    }

    return NextResponse.json({
      ...updated,
      ...(emailNotification ? { emailNotification } : {}),
    });
  } catch {
    return NextResponse.json({ error: "Заявка не найдена" }, { status: 404 });
  }
}

export async function DELETE(request: Request) {
  const auth = await authorizeAdmin(request, "personal:delete");
  if (!auth.ok) return adminDenied(auth);
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "Некорректные данные" }, { status: 400 }); }
  const id = body.id;
  if (typeof id !== "string" || !id.trim()) return NextResponse.json({ error: "Укажите id" }, { status: 400 });
  try {
    await prisma.quickOrder.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Заявка не найдена" }, { status: 404 });
  }
}
