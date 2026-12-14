import assert from "node:assert/strict";
import test from "node:test";
import { orderMailDraft } from "../../src/lib/orderMailDraft";

const order = {
  id: "abc12345678", source: "checkout" as const, email: "anna+shop@example.org",
  name: "Анна", createdAt: "2026-05-10T12:00:00Z", total: 900, adminNote: "Только для менеджера",
};
const items = [{ productName: "A&B #1 + 50%", quantity: 2, isPack: true }];

test("Обычный заказ сохраняет спецсимволы и не раскрывает заметку менеджера", () => {
  const draft = orderMailDraft(order, items, "СДЭК")!;
  assert.equal(draft.to, order.email);
  assert.match(draft.subject, /№ABC12345/);
  const body = draft.message;
  assert.doesNotMatch(body, /С уважением|команда hittabak/);
  assert.ok(body.includes("Здравствуйте, Анна!"));
  assert.ok(body.includes("A&B #1 + 50% × 2 (упаковка)"));
  assert.ok(body.includes("900 ₽"));
  assert.ok(body.includes("СДЭК"));
  assert.ok(!body.includes(order.adminNote));
});

test("Быстрый заказ содержит товар без фиктивной суммы и доставки", () => {
  const body = orderMailDraft({ ...order, source: "quick-order", total: 0 }, items)!.message;
  assert.ok(body.includes(items[0].productName));
  assert.doesNotMatch(body, /₽|Доставка/);
});

test("Для пустого адреса и нескольких получателей черновик не создаётся", () => {
  for (const email of ["", "invalid", "a@example.org,b@example.org", "a@example.org?cc=b@example.org"]) {
    assert.equal(orderMailDraft({ ...order, email }, []), null);
  }
});
