import { randomUUID } from "crypto";
import { mkdir, readFile, unlink, writeFile } from "fs/promises";
import path from "path";

export const MAX_MAIL_ATTACHMENT_SIZE = 8 * 1024 * 1024;
export const MAX_MAIL_ATTACHMENTS = 5;
export const MAX_MAIL_ATTACHMENTS_TOTAL = 10 * 1024 * 1024;

export interface MailAttachmentMeta {
  id: string;
  filename: string;
  contentType: string;
  size: number;
}

export interface MailAttachmentContent extends MailAttachmentMeta {
  content: Buffer;
}

const STORAGE_DIRECTORY = path.join(process.cwd(), "storage", "mail-attachments");
const SAFE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function cleanFilename(value: string) {
  const base = path.basename(value).replace(/[\r\n\\/<>:"|?*\u0000-\u001f]/g, "_").trim();
  return (base || "attachment").slice(0, 120);
}

function detectAttachment(buffer: Buffer, filename: string): { extension: string; contentType: string } | null {
  const extension = path.extname(filename).toLowerCase();
  if (extension === ".pdf" && buffer.subarray(0, 5).toString("ascii") === "%PDF-") {
    return { extension, contentType: "application/pdf" };
  }
  if (extension === ".jpg" || extension === ".jpeg") {
    if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return { extension: ".jpg", contentType: "image/jpeg" };
    }
  }
  if (extension === ".png" && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return { extension, contentType: "image/png" };
  }
  if (extension === ".gif" && ["GIF87a", "GIF89a"].includes(buffer.subarray(0, 6).toString("ascii"))) {
    return { extension, contentType: "image/gif" };
  }
  if (extension === ".webp" && buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") {
    return { extension, contentType: "image/webp" };
  }
  if ([".docx", ".xlsx", ".pptx", ".zip"].includes(extension) && buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04) {
    const officeTypes: Record<string, string> = {
      ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      ".zip": "application/zip",
    };
    return { extension, contentType: officeTypes[extension] };
  }
  if (extension === ".txt" || extension === ".csv") {
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
      if (!text.includes("\u0000")) return { extension, contentType: extension === ".csv" ? "text/csv; charset=utf-8" : "text/plain; charset=utf-8" };
    } catch {
      return null;
    }
  }
  return null;
}

export function parseMailAttachmentMetadata(raw: string): MailAttachmentMeta[] {
  try {
    const parsed: unknown = JSON.parse(raw || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item): MailAttachmentMeta[] => {
      if (!item || typeof item !== "object") return [];
      const value = item as Record<string, unknown>;
      if (typeof value.id !== "string" || !SAFE_ID.test(value.id)) return [];
      if (typeof value.filename !== "string" || typeof value.contentType !== "string" || typeof value.size !== "number") return [];
      if (!Number.isInteger(value.size) || value.size < 0 || value.size > MAX_MAIL_ATTACHMENT_SIZE) return [];
      return [{ id: value.id, filename: cleanFilename(value.filename), contentType: value.contentType.slice(0, 100), size: value.size }];
    }).slice(0, MAX_MAIL_ATTACHMENTS);
  } catch {
    return [];
  }
}

export async function saveMailAttachment(file: File, currentAttachments: MailAttachmentMeta[]): Promise<MailAttachmentMeta> {
  if (currentAttachments.length >= MAX_MAIL_ATTACHMENTS) throw new Error("Можно добавить не более 5 вложений");
  if (!file.size || file.size > MAX_MAIL_ATTACHMENT_SIZE) throw new Error("Максимальный размер одного вложения — 8 МБ");
  if (currentAttachments.reduce((sum, item) => sum + item.size, 0) + file.size > MAX_MAIL_ATTACHMENTS_TOTAL) {
    throw new Error("Общий размер вложений не должен превышать 10 МБ");
  }

  const filename = cleanFilename(file.name);
  const buffer = Buffer.from(await file.arrayBuffer());
  const detected = detectAttachment(buffer, filename);
  if (!detected) throw new Error("Поддерживаются PDF, TXT, CSV, JPG, PNG, GIF, WEBP, DOCX, XLSX, PPTX и ZIP с подтверждённым содержимым");

  await mkdir(STORAGE_DIRECTORY, { recursive: true, mode: 0o700 });
  const id = randomUUID();
  await writeFile(path.join(STORAGE_DIRECTORY, id), buffer, { flag: "wx", mode: 0o600 });
  return { id, filename, contentType: detected.contentType, size: buffer.length };
}

export async function removeMailAttachment(id: string) {
  if (!SAFE_ID.test(id)) throw new Error("Некорректный идентификатор вложения");
  try {
    await unlink(path.join(STORAGE_DIRECTORY, id));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export async function loadMailAttachmentContents(raw: string): Promise<MailAttachmentContent[]> {
  const metadata = parseMailAttachmentMetadata(raw);
  const files: MailAttachmentContent[] = [];
  for (const attachment of metadata) {
    const content = await readFile(path.join(STORAGE_DIRECTORY, attachment.id));
    if (content.length !== attachment.size) throw new Error("Размер вложения изменился или файл повреждён");
    files.push({ ...attachment, content });
  }
  const total = files.reduce((sum, file) => sum + file.content.length, 0);
  if (total > MAX_MAIL_ATTACHMENTS_TOTAL) throw new Error("Общий размер вложений превышает допустимый предел");
  return files;
}
