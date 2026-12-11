import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/prisma";
import { signToken } from "../../src/lib/auth";
import { GET as getMailSettings, PUT as updateMailSettings } from "../../src/app/api/admin/mail/route";
import { PATCH as patchInquiry } from "../../src/app/api/admin/inquiries/route";
import { PATCH as patchQuickOrder } from "../../src/app/api/admin/quick-orders/route";

test("admin mail settings control completion emails and status changes send only once", async () => {
  const originalEnv = {
    JWT_SECRET: process.env.JWT_SECRET,
    SMTP_API_URL: process.env.SMTP_API_URL,
    SMTP_API_KEY: process.env.SMTP_API_KEY,
    SMTP_FROM_EMAIL: process.env.SMTP_FROM_EMAIL,
    ADMIN_EMAIL: process.env.ADMIN_EMAIL,
    NEXT_PUBLIC_BASE_URL: process.env.NEXT_PUBLIC_BASE_URL,
  };
  const oldFetch = globalThis.fetch;
  let sentCount = 0;
  let lastEmailBody = "";

  process.env.JWT_SECRET ||= "security-test-secret-that-is-at-least-32-characters";
  process.env.SMTP_API_URL = "https://mail.example.test";
  process.env.SMTP_API_KEY = "mail-test-key";
  process.env.SMTP_FROM_EMAIL = "orders@example.test";
  process.env.ADMIN_EMAIL = "admin@example.test";
  process.env.NEXT_PUBLIC_BASE_URL = "https://shop.example.test";
  globalThis.fetch = async (_url: RequestInfo | URL, options?: RequestInit) => {
    sentCount += 1;
    const payload = JSON.parse(String(options?.body)) as { html?: string };
    lastEmailBody = payload.html || "";
    return new Response('{"id":"mail-test"}', { status: 200 });
  };

  const adminId = `mail-admin-${Date.now()}`;
  const inquiryId = `mail-inquiry-${Date.now()}`;
  const quickOrderId = `mail-quick-${Date.now()}`;
  const disabledQuickOrderId = `mail-quick-disabled-${Date.now()}`;
  const token = signToken({ id: adminId, username: adminId, role: "admin" });
  const authHeaders = { Authorization: `Bearer ${token}` };

  try {
    await prisma.admin.create({
      data: { id: adminId, username: adminId, password: "test-password", role: "admin" },
    });
    await prisma.mailSettings.upsert({
      where: { id: "default" },
      update: { autoReplyOnOrderCompletion: true },
      create: { id: "default", autoReplyOnOrderCompletion: true },
    });
    await prisma.siteSettings.upsert({
      where: { id: "default" },
      update: { disableCheckoutEmailVerification: false },
      create: { id: "default", disableCheckoutEmailVerification: false },
    });

    const settingsResponse = await getMailSettings(new Request("http://localhost/api/admin/mail", {
      headers: authHeaders,
    }));
    assert.equal(settingsResponse.status, 200);
    const settings = await settingsResponse.json() as { configured: boolean; senderEmail: string; adminNotificationEmail: string };
    assert.equal(settings.configured, true);
    assert.equal(settings.senderEmail, "orders@example.test");
    assert.equal(settings.adminNotificationEmail, "admin@example.test");

    const savedSettingsResponse = await updateMailSettings(new Request("http://localhost/api/admin/mail", {
      method: "PUT",
      headers: { ...authHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ autoReplyOnOrderCompletion: true }),
    }));
    assert.equal(savedSettingsResponse.status, 200);

    await prisma.inquiry.create({
      data: {
        id: inquiryId,
        name: "Покупатель",
        email: "buyer@example.test",
        phone: "+70000000000",
        emailVerified: true,
        items: JSON.stringify([{ productId: "unknown-product", productName: "Товар" }]),
      },
    });

    const firstInquiryResponse = await patchInquiry(new Request("http://localhost/api/admin/inquiries", {
      method: "PATCH",
      headers: { ...authHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ id: inquiryId, status: "done" }),
    }));
    assert.equal(firstInquiryResponse.status, 200);
    const firstInquiry = await firstInquiryResponse.json() as { emailNotification?: { status: string } };
    assert.equal(firstInquiry.emailNotification?.status, "sent");
    assert.match(lastEmailBody, /Спасибо за покупку/);
    assert.match(lastEmailBody, /оставить отзыв/);
    assert.equal(sentCount, 1);

    const repeatedInquiryResponse = await patchInquiry(new Request("http://localhost/api/admin/inquiries", {
      method: "PATCH",
      headers: { ...authHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ id: inquiryId, status: "done" }),
    }));
    assert.equal(repeatedInquiryResponse.status, 200);
    const repeatedInquiry = await repeatedInquiryResponse.json() as { emailNotification?: unknown };
    assert.equal(repeatedInquiry.emailNotification, undefined);
    assert.equal(sentCount, 1);

    await prisma.quickOrder.create({
      data: {
        id: quickOrderId,
        name: "Покупатель",
        email: "quick-buyer@example.test",
        phone: "+70000000000",
        productId: "unknown-product",
        productName: "Товар",
      },
    });
    const quickOrderResponse = await patchQuickOrder(new Request("http://localhost/api/admin/quick-orders", {
      method: "PATCH",
      headers: { ...authHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ id: quickOrderId, status: "done" }),
    }));
    assert.equal(quickOrderResponse.status, 200);
    const quickOrder = await quickOrderResponse.json() as { emailNotification?: { status: string } };
    assert.equal(quickOrder.emailNotification?.status, "sent");
    assert.equal(sentCount, 2);

    await updateMailSettings(new Request("http://localhost/api/admin/mail", {
      method: "PUT",
      headers: { ...authHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ autoReplyOnOrderCompletion: false }),
    }));
    await prisma.quickOrder.create({
      data: {
        id: disabledQuickOrderId,
        name: "Покупатель",
        email: "no-mail@example.test",
        phone: "+70000000000",
        productId: "unknown-product",
        productName: "Товар",
      },
    });
    const disabledResponse = await patchQuickOrder(new Request("http://localhost/api/admin/quick-orders", {
      method: "PATCH",
      headers: { ...authHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ id: disabledQuickOrderId, status: "done" }),
    }));
    const disabledResult = await disabledResponse.json() as { emailNotification?: { status: string; reason?: string } };
    assert.equal(disabledResult.emailNotification?.status, "skipped");
    assert.equal(disabledResult.emailNotification?.reason, "disabled");
    assert.equal(sentCount, 2);
  } finally {
    await prisma.inquiry.deleteMany({ where: { id: inquiryId } });
    await prisma.quickOrder.deleteMany({ where: { id: { in: [quickOrderId, disabledQuickOrderId] } } });
    await prisma.admin.deleteMany({ where: { id: adminId } });
    await prisma.mailSettings.update({
      where: { id: "default" },
      data: { autoReplyOnOrderCompletion: true },
    }).catch(() => undefined);
    globalThis.fetch = oldFetch;
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
