import { randomUUID } from "node:crypto";
import { adminDenied, authorizeAdmin } from "@/lib/adminAuthorization";
import { prisma } from "@/lib/prisma";

const PAGE_SIZE = 10;

type ContactRow = { name: string; phone: string; email: string };

export async function GET(request: Request) {
  const auth = await authorizeAdmin(request, "personal:read");
  if (!auth.ok) return adminDenied(auth);

  const requestedPage = Number(new URL(request.url).searchParams.get("page") ?? 1);
  const offset = (requestedPage - 1) * PAGE_SIZE;
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isInteger(requestedPage)) {
    return Response.json({ error: "Некорректный номер страницы" }, { status: 400 });
  }

  const rows = await prisma.$queryRaw<ContactRow[]>`
    WITH contacts AS (
      SELECT id, name, phone, email, createdAt, 1 AS manual, 'manual' AS source FROM ClientContact
      UNION ALL
      SELECT o.id, COALESCE(NULLIF(TRIM(o.name), ''), TRIM(u.name || ' ' || u.lastName)),
        COALESCE(NULLIF(TRIM(o.phone), ''), u.phone), u.email, o.createdAt, 0, 'order'
      FROM "Order" o JOIN User u ON u.id = o.userId
      UNION ALL
      SELECT id, name, phone, email, createdAt, 0, 'inquiry' FROM Inquiry
      UNION ALL
      SELECT id, name, phone, email, createdAt, 0, 'quick' FROM QuickOrder
    ), normalized AS (
      SELECT *, LOWER(TRIM(email)) AS normalizedEmail, TRIM(phone) AS normalizedPhone,
        julianday(createdAt) AS contactDate
      FROM contacts
    ), ranked AS (
      SELECT *, ROW_NUMBER() OVER (
        PARTITION BY normalizedEmail, CASE WHEN normalizedEmail = '' THEN normalizedPhone ELSE '' END
        ORDER BY manual DESC, contactDate DESC, source, id DESC
      ) AS rank
      FROM normalized WHERE normalizedEmail <> '' OR normalizedPhone <> ''
    )
    SELECT name, normalizedPhone AS phone, normalizedEmail AS email FROM ranked
    WHERE rank = 1
    ORDER BY contactDate DESC, source, id DESC
    LIMIT ${PAGE_SIZE + 1} OFFSET ${offset}
  `;
  return Response.json({ contacts: rows.slice(0, PAGE_SIZE), hasNext: rows.length > PAGE_SIZE }, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  const auth = await authorizeAdmin(request, "personal:write");
  if (!auth.ok) return adminDenied(auth);

  const body: unknown = await request.json().catch(() => null);
  const fields = body as Partial<Record<keyof ContactRow, unknown>> | null;
  const name = typeof fields?.name === "string" ? fields.name.trim() : "";
  const phone = typeof fields?.phone === "string" ? fields.phone.trim() : "";
  const email = typeof fields?.email === "string" ? fields.email.trim().toLowerCase() : "";
  if (!name || name.length > 150 || phone.length > 40 || !/^\+?[\d ().-]+$/.test(phone) ||
      phone.replace(/\D/g, "").length < 5 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return Response.json({ error: "Укажите имя, корректные телефон и email" }, { status: 400 });
  }

  const inserted = await prisma.$executeRaw`
    INSERT INTO ClientContact (id, name, phone, email)
    VALUES (${randomUUID()}, ${name}, ${phone}, ${email})
    ON CONFLICT(email) DO NOTHING
  `;
  if (!inserted) {
    return Response.json({ error: "Клиент с таким email уже добавлен вручную" }, { status: 409 });
  }
  return Response.json({ success: true }, { status: 201 });
}
