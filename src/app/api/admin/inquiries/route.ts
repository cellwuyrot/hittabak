import { authorizeAdmin, adminDenied } from "@/lib/adminAuthorization";
import { prisma } from "@/lib/prisma";
import { NextRequest } from "next/server";
import { sendOrderCompletionEmail, sendStatusUpdateNotification } from "@/lib/mail";
import { getSiteSettings } from "@/lib/siteSettings";
import { getMailSettings } from "@/lib/mailSettings";

export async function GET(req: NextRequest) {
  const auth = await authorizeAdmin(req, "personal:read");
  if (!auth.ok) return adminDenied(auth);

  const inquiries = await prisma.inquiry.findMany({
    orderBy: { createdAt: "desc" },
  });
  return Response.json(inquiries);
}

export async function PATCH(req: NextRequest) {
  const auth = await authorizeAdmin(req, "personal:write");
  if (!auth.ok) return adminDenied(auth);

  let body: Record<string, unknown>;
  try {
    body = await req.json() as Record<string, unknown>;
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

  const [settings, mailSettings] = await Promise.all([getSiteSettings(), getMailSettings()]);
  const existing = await prisma.inquiry.findUnique({ where: { id: id.trim() } });
  if (!existing) return Response.json({ error: "Заявка не найдена" }, { status: 404 });

  const nextStatus = status === undefined ? existing.status : status.trim();
  const statusChanged = status !== undefined && existing.status !== nextStatus;
  let statusTransitionApplied = false;
  let updated: Awaited<ReturnType<typeof prisma.inquiry.update>> = existing;
  if (statusChanged) {
    const change = await prisma.inquiry.updateMany({
      where: { id: existing.id, status: existing.status },
      data: {
        status: nextStatus,
        ...(adminNote !== undefined ? { adminNote: adminNote.trim() } : {}),
      },
    });
    statusTransitionApplied = change.count === 1;
    if (!statusTransitionApplied && adminNote !== undefined) {
      await prisma.inquiry.update({ where: { id: existing.id }, data: { adminNote: adminNote.trim() } });
    }
    const latest = await prisma.inquiry.findUnique({ where: { id: existing.id } });
    if (!latest) return Response.json({ error: "Заявка не найдена" }, { status: 404 });
    updated = latest;
  } else {
    updated = await prisma.inquiry.update({
      where: { id: existing.id },
      data: {
        ...(status !== undefined ? { status: nextStatus } : {}),
        ...(adminNote !== undefined ? { adminNote: adminNote.trim() } : {}),
      },
    });
  }

  let emailNotification: { status: "sent" | "failed" | "skipped"; reason?: string } | undefined;
  if (statusTransitionApplied) {
    if (nextStatus === "done" || nextStatus === "completed") {
      if (!mailSettings.autoReplyOnOrderCompletion) {
        emailNotification = { status: "skipped", reason: "disabled" };
      } else if (!existing.email) {
        emailNotification = { status: "skipped", reason: "missing_email" };
      } else if (!existing.emailVerified && !settings.disableCheckoutEmailVerification) {
        emailNotification = { status: "skipped", reason: "unverified_email" };
      } else {
        let itemSnapshots: Array<{ productId?: string; productName?: string }> = [];
        try {
          const parsed: unknown = JSON.parse(existing.items || "[]");
          if (Array.isArray(parsed)) itemSnapshots = parsed as Array<{ productId?: string; productName?: string }>;
        } catch {
          itemSnapshots = [];
        }
        const productIds = [...new Set(itemSnapshots
          .map((item) => item?.productId)
          .filter((value): value is string => typeof value === "string" && value.length > 0))];
        const productDetails = productIds.length
          ? await prisma.product.findMany({
            where: { id: { in: productIds } },
            select: { id: true, name: true, slug: true },
          })
          : [];
        const productMap = new Map(productDetails.map((product) => [product.id, product]));
        const completionProducts = itemSnapshots.map((item) => {
          const product = item?.productId ? productMap.get(item.productId) : undefined;
          return {
            name: product?.name || item?.productName || "Товар",
            slug: product?.slug,
          };
        });
        const result = await sendOrderCompletionEmail(existing.email, existing.name, existing.id, completionProducts);
        emailNotification = result.success ? { status: "sent" } : { status: "failed" };
      }
    } else if (existing.email && (existing.emailVerified || settings.disableCheckoutEmailVerification)) {
      sendStatusUpdateNotification(existing.email, existing.name, nextStatus, existing.id)
        .catch((err) => console.error("Failed to send status notification:", err));
    }
  }

  return Response.json({
    ...updated,
    ...(emailNotification ? { emailNotification } : {}),
  });
}

export async function DELETE(req: NextRequest) {
  const auth = await authorizeAdmin(req, "personal:delete");
  if (!auth.ok) return adminDenied(auth);

  let body: Record<string, unknown>;
  try {
    body = await req.json() as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Некорректные данные" }, { status: 400 });
  }
  const id = body.id;
  if (typeof id !== "string" || !id.trim()) return Response.json({ error: "Укажите id" }, { status: 400 });
  await prisma.inquiry.delete({ where: { id: id.trim() } });
  return Response.json({ success: true });
}
