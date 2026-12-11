import test from "node:test";
import assert from "node:assert/strict";
import { loadMailAttachmentContents, removeMailAttachment, saveMailAttachment } from "../../src/lib/mailAttachments";

test("mail attachments are validated, stored privately and loaded for the provider", async () => {
  const pdf = new File([Buffer.from("%PDF-1.7\ncontent")], "invoice.pdf", { type: "application/pdf" });
  const saved = await saveMailAttachment(pdf, []);
  try {
    assert.match(saved.id, /^[0-9a-f-]{36}$/i);
    assert.equal(saved.contentType, "application/pdf");
    const [loaded] = await loadMailAttachmentContents(JSON.stringify([saved]));
    assert.equal(loaded.filename, "invoice.pdf");
    assert.equal(loaded.content.toString("ascii"), "%PDF-1.7\ncontent");
  } finally {
    await removeMailAttachment(saved.id);
  }
  await assert.rejects(
    () => saveMailAttachment(new File(["not a pdf"], "fake.pdf"), []),
    /Поддерживаются/,
  );
});
