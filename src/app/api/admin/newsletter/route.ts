import { authorizeAdmin, adminDenied } from "@/lib/adminAuthorization";
import { prisma } from "@/lib/prisma";

function csvCell(value: string) {
  const safe = /^[=+\-@\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export async function GET(request: Request) {
  const auth = await authorizeAdmin(request, "data:export");
  if (!auth.ok) return adminDenied(auth);

  const subscribers = await prisma.newsletterSubscriber.findMany({
    orderBy: { consentedAt: "desc" },
  });
  const lines = subscribers.map(({ email, consentedAt }) => [email, consentedAt.toISOString()].map(csvCell).join(","));
  return new Response(["email,consented_at", ...lines].join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="newsletter.csv"',
      "Cache-Control": "no-store",
    },
  });
}

export async function DELETE(request: Request) {
  const auth = await authorizeAdmin(request, "settings:manage");
  if (!auth.ok) return adminDenied(auth);

  const body = await request.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return Response.json({ error: "Укажите адрес подписчика" }, { status: 400 });
  }

  const result = await prisma.newsletterSubscriber.deleteMany({ where: { email } });
  return Response.json({ removed: result.count > 0 });
}
