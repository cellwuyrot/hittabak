/* eslint-disable @typescript-eslint/no-explicit-any */
import test from "node:test";
import assert from "node:assert/strict";
import { escapeHtml, getMailTransportStatus, sendEmail, sendNewInquiryNotification, sendOrderCompletionEmail, sendCustomEmail } from "../../src/lib/mail";

test("mail templates escape untrusted HTML and have no transport fallback", async () => {
  assert.equal(escapeHtml("<img src=x onerror=alert(1)>"), "&lt;img src=x onerror=alert(1)&gt;");
  const oldUrl = process.env.SMTP_API_URL;
  delete process.env.SMTP_API_URL;
  assert.deepEqual(await sendEmail({ to: "a@example.test", subject: "x", html: "x" }), {
    success: false,
    error: "Mail transport unavailable",
  });
  process.env.SMTP_API_URL = oldUrl;

  process.env.SMTP_API_URL = "https://mail.test";
  process.env.SMTP_API_KEY = "test";
  process.env.SMTP_FROM_EMAIL = "n@example.test";
  process.env.ADMIN_EMAIL = "admin@example.test";
  let body = "";
  (globalThis as any).fetch = async (_url: unknown, options: any) => {
    body = options.body;
    return new Response('{"id":"mock"}');
  };
  await sendNewInquiryNotification({
    name: "<b>Eve</b>",
    email: "eve@example.test",
    phone: "+70000000000",
    items: "[]",
    total: 1,
    address: "<script>x</script>",
    comment: "<img src=x>",
    preferredContact: "email",
    deliveryMethod: "pickup",
  });
  assert.doesNotMatch(JSON.parse(body).html, /<b>Eve|<script>|<img src=x>/);
});

test("mail timeout is sanitized and secrets are not logged", async () => {
  process.env.SMTP_API_URL = "https://mail.test";
  process.env.SMTP_API_KEY = "secret-mail-key";
  process.env.SMTP_FROM_EMAIL = "n@example.test";
  const messages: string[] = [];
  const oldError = console.error;
  console.error = (...args: unknown[]) => messages.push(JSON.stringify(args));
  (globalThis as any).fetch = async (_url: unknown, options: any) =>
    new Promise((_resolve, reject) => options.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
  const result = await sendEmail({ to: "a@example.test", subject: "token-secret", html: "token-secret" });
  console.error = oldError;
  assert.equal(result.success, false);
  assert.doesNotMatch(messages.join(" "), /secret-mail-key|token-secret|a@example/);
});

test("order completion email uses the configured transport and links to product reviews", async () => {
  const oldEnv = {
    SMTP_API_URL: process.env.SMTP_API_URL,
    SMTP_API_KEY: process.env.SMTP_API_KEY,
    SMTP_FROM_EMAIL: process.env.SMTP_FROM_EMAIL,
    ADMIN_EMAIL: process.env.ADMIN_EMAIL,
    NEXT_PUBLIC_BASE_URL: process.env.NEXT_PUBLIC_BASE_URL,
  };
  const oldFetch = globalThis.fetch;
  const capturedBodies: Record<string, unknown>[] = [];

  process.env.SMTP_API_URL = "https://mail.test";
  process.env.SMTP_API_KEY = "mail-test-key";
  process.env.SMTP_FROM_EMAIL = "orders@example.test";
  process.env.ADMIN_EMAIL = "admin@example.test";
  process.env.NEXT_PUBLIC_BASE_URL = "https://shop.example.test";
  globalThis.fetch = async (_url: unknown, options?: RequestInit) => {
    capturedBodies.push(JSON.parse(String(options?.body)) as Record<string, unknown>);
    return new Response('{"id":"completion-email"}', { status: 200 });
  };

  try {
    assert.deepEqual(getMailTransportStatus(), {
      configured: true,
      senderEmail: "orders@example.test",
      adminNotificationEmail: "admin@example.test",
    });

    const result = await sendOrderCompletionEmail(
      "buyer@example.test",
      "<script>Покупатель</script>",
      "order-12345678",
      [{ name: "<b>Товар</b>", slug: "model-a" }],
    );

    assert.equal(result.success, true);
    const requestBody = capturedBodies[0];
    assert.ok(requestBody, "mail transport should capture the provider payload");
    assert.equal(requestBody.from_email, "orders@example.test");
    assert.equal(requestBody.to, "buyer@example.test");
    assert.equal(requestBody.subject, "Ваш заказ завершён — спасибо за покупку!");
    const html = String(requestBody.html);
    assert.match(html, /заказ/i);
    assert.match(html, /Спасибо, что выбрали hittabak/);
    assert.match(html, /оставить отзыв/);
    assert.match(html, /https:\/\/shop\.example\.test\/product\/model-a/);
    assert.doesNotMatch(html, /<script>|<b>Товар<\/b>/);
  } finally {
    globalThis.fetch = oldFetch;
    for (const [key, value] of Object.entries(oldEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});


test("mail send supports attachments in provider payload and escapes manually composed text", async () => {
  const oldFetch = globalThis.fetch;
  const oldEnv = {
    SMTP_API_URL: process.env.SMTP_API_URL,
    SMTP_API_KEY: process.env.SMTP_API_KEY,
    SMTP_FROM_EMAIL: process.env.SMTP_FROM_EMAIL,
  };
  process.env.SMTP_API_URL = "https://mail.test";
  process.env.SMTP_API_KEY = "attachment-test-key";
  process.env.SMTP_FROM_EMAIL = "store@example.test";
  const capturedBodies: Record<string, unknown>[] = [];
  globalThis.fetch = async (_url: unknown, options?: RequestInit) => {
    capturedBodies.push(JSON.parse(String(options?.body)) as Record<string, unknown>);
    return new Response('{"id":"attachment-test"}');
  };
  try {
    const file = {
      id: "00000000-0000-4000-8000-000000000001",
      filename: "terms.pdf",
      contentType: "application/pdf",
      size: 3,
      content: Buffer.from("pdf"),
    };
    const result = await sendEmail({ to: "buyer@example.test", subject: "Документы", html: "<p>Письмо</p>", attachments: [file] });
    assert.equal(result.success, true);
    const attachmentPayload = capturedBodies[0];
    assert.ok(attachmentPayload, "mail transport should capture the attachment payload");
    assert.deepEqual(attachmentPayload.attachments, [{ filename: "terms.pdf", content: Buffer.from("pdf").toString("base64"), content_type: "application/pdf" }]);

    const customResult = await sendCustomEmail("buyer@example.test", "Тест", `Привет <script>alert(1)</script>

Спасибо`);
    assert.equal(customResult.success, true);
    const customPayload = capturedBodies[1];
    assert.ok(customPayload, "mail transport should capture the custom email payload");
    assert.doesNotMatch(String(customPayload.html), /<script>/);
    assert.match(String(customPayload.html), /&lt;script&gt;/);
    assert.equal(String(customPayload.html).match(/С уважением, команда hittabak/g)?.length, 1);
  } finally {
    globalThis.fetch = oldFetch;
    for (const [key, value] of Object.entries(oldEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
