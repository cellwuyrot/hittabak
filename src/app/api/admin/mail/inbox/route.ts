import { Resend } from "resend";
import { adminDenied, authorizeAdmin } from "@/lib/adminAuthorization";
import { sanitizeRichText } from "@/lib/sanitizeRichText";

const headers = { "Cache-Control": "no-store" };
const validId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function GET(request: Request) {
  const auth = await authorizeAdmin(request, "settings:manage");
  if (!auth.ok) return adminDenied(auth);

  const key = process.env.RESEND_INBOUND_API_KEY?.trim();
  if (!key) {
    return Response.json({ error: "Входящая почта не настроена. Добавьте RESEND_INBOUND_API_KEY на сервере." }, { status: 503, headers });
  }

  const params = new URL(request.url).searchParams;
  const id = params.get("id");
  const after = params.get("after");
  if ((id !== null && !validId.test(id)) || (after !== null && !validId.test(after)) || (id && after)) {
    return Response.json({ error: "Некорректный идентификатор письма" }, { status: 400, headers });
  }

  const receiving = new Resend(key).emails.receiving;
  try {
    if (id) {
      const { data, error } = await receiving.get(id);
      if (error?.name === "not_found") {
        return Response.json({ error: "Письмо не найдено" }, { status: 404, headers });
      }
      if (!data) return providerError();
      const html = data.text?.trim() ? "" : sanitizeRichText(data.html)
        .replace(/<img\b[^>]*>/gi, "")
        .replace(/<a\b[^>]*>/gi, "<a>");
      return Response.json({
        id: data.id, subject: data.subject, from: data.from, to: data.to, createdAt: data.created_at,
        text: data.text, html,
        attachments: data.attachments.map(({ filename }) => filename ?? "Без имени"),
      }, { headers });
    }

    const { data } = await receiving.list({ limit: 20, ...(after ? { after } : {}) });
    if (!data) return providerError();
    const messages = data.data.map(({ id, subject, from, created_at }) => ({ id, subject, from, createdAt: created_at }));
    return Response.json({ messages, nextCursor: data.has_more ? messages.at(-1)?.id ?? null : null }, { headers });
  } catch {
    return providerError();
  }
}

function providerError() {
  return Response.json({ error: "Не удалось получить письма. Проверьте подключение Resend и права ключа." }, { status: 502, headers });
}
