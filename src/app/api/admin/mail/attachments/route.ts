import { authorizeAdmin, adminDenied } from "@/lib/adminAuthorization";
import { getMailSettings } from "@/lib/mailSettings";
import { parseMailAttachmentMetadata, removeMailAttachment, saveMailAttachment } from "@/lib/mailAttachments";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  const auth = await authorizeAdmin(request, "settings:manage");
  if (!auth.ok) return adminDenied(auth);
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 9 * 1024 * 1024) return Response.json({ error: "Общий размер запроса слишком большой" }, { status: 413 });
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) return Response.json({ error: "Файл не выбран" }, { status: 400 });
    const settings = await getMailSettings();
    const current = parseMailAttachmentMetadata(settings.attachmentsJson);
    const added = await saveMailAttachment(file, current);
    const attachments = [...current, added];
    try {
      await prisma.mailSettings.update({ where: { id: "default" }, data: { attachmentsJson: JSON.stringify(attachments) } });
    } catch (error) {
      await removeMailAttachment(added.id).catch(() => undefined);
      throw error;
    }
    return Response.json({ success: true, attachment: added, attachments });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const isValidationError = /размер|не более|поддерживаются|подтверждённые|общий размер/i.test(message);
    if (!isValidationError) console.error("Mail attachment upload failed");
    return Response.json({ error: isValidationError ? message : "Не удалось загрузить вложение" }, { status: isValidationError ? 400 : 500 });
  }
}

export async function DELETE(request: Request) {
  const auth = await authorizeAdmin(request, "settings:manage");
  if (!auth.ok) return adminDenied(auth);
  let body: { id?: unknown };
  try {
    body = await request.json() as { id?: unknown };
  } catch {
    return Response.json({ error: "Некорректные данные" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || typeof body.id !== "string") return Response.json({ error: "Не указано вложение" }, { status: 400 });

  const settings = await getMailSettings();
  const current = parseMailAttachmentMetadata(settings.attachmentsJson);
  const attachment = current.find((item) => item.id === body.id);
  if (!attachment) return Response.json({ error: "Вложение не найдено" }, { status: 404 });

  const next = current.filter((item) => item.id !== body.id);
  await prisma.mailSettings.update({ where: { id: "default" }, data: { attachmentsJson: JSON.stringify(next) } });
  await removeMailAttachment(body.id);
  return Response.json({ success: true, attachments: next });
}
