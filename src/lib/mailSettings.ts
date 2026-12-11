import { prisma } from "@/lib/prisma";
import { parseMailAttachmentMetadata } from "@/lib/mailAttachments";

export const MAIL_FONT_FAMILIES = [
  "Arial, Helvetica, sans-serif",
  "Verdana, Geneva, sans-serif",
  "Tahoma, Geneva, sans-serif",
  "Georgia, 'Times New Roman', serif",
  "'Trebuchet MS', Helvetica, sans-serif",
  "'Courier New', Courier, monospace",
] as const;

export function normalizeMailFontFamily(value: unknown): string {
  return typeof value === "string" && MAIL_FONT_FAMILIES.includes(value as (typeof MAIL_FONT_FAMILIES)[number])
    ? value
    : MAIL_FONT_FAMILIES[0];
}

export function normalizeMailFontSize(value: unknown): number {
  const size = typeof value === "number" ? value : Number(value);
  return Number.isInteger(size) ? Math.min(20, Math.max(12, size)) : 15;
}

export async function getMailSettings() {
  return prisma.mailSettings.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" },
  });
}

export function getMailAttachmentList(attachmentsJson: string) {
  return parseMailAttachmentMetadata(attachmentsJson);
}
