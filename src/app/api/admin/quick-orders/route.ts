import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeAdmin, adminDenied } from "@/lib/adminAuthorization";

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
    const updated = await prisma.quickOrder.update({
      where: { id: id.trim() },
      data: {
        ...(typeof status === "string" ? { status } : {}),
        ...(typeof adminNote === "string" ? { adminNote: adminNote.trim() } : {}),
      },
    });
    return NextResponse.json(updated);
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
