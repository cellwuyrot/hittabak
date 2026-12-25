import { escapeHtml, sendEmail } from "@/lib/mail";
import { prisma } from "@/lib/prisma";

export async function deliverContactNotification(contact: {
  id: string;
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
}) {
  const started = new Date();
  const claim = await prisma.contactMessage.updateMany({
    where: {
      id: contact.id,
      status: "mail-pending",
      retentionUntil: { gt: started },
      OR: [{ notificationAttemptAt: null }, { notificationAttemptAt: { lt: new Date(started.getTime() - 60_000) } }],
    },
    data: { notificationAttemptAt: started },
  });
  if (!claim.count) return false;

  const { id, name, email, phone, message, subject } = contact;
  const delivery = await sendEmail({
    to: "hittabak@hittabak.ru",
    subject: "Обращение с сайта: " + (subject || "Обратная связь"),
    html: `<p>Имя: ${escapeHtml(name)}</p><p>Email: <a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a></p><p>Телефон: ${escapeHtml(phone || "—")}</p><p>${escapeHtml(message).replace(/\r?\n/g, "<br>")}</p>`,
  });
  await prisma.contactMessage.updateMany({
    where: { id, notificationAttemptAt: started },
    data: delivery.success
      ? { notificationSentAt: new Date(), notificationAttemptAt: null, status: "new" }
      : { notificationAttemptAt: null },
  });
  return delivery.success;
}
