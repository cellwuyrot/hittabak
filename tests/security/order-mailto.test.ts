import assert from "node:assert/strict";
import test from "node:test";
import { orderMailto } from "../../src/lib/orderMailto";

const order = {
  id: "abc12345678", source: "checkout" as const, email: "anna+shop@example.org",
  name: "Анна", createdAt: "2026-05-10T12:00:00Z", total: 900, adminNote: "Только для менеджера",
};
const items = [{ productName: "A&B #1 + 50%", quantity: 2, isPack: true }];

test("Обычный заказ сохраняет спецсимволы и не раскрывает заметку менеджера", () => {
  const url = new URL(orderMailto(order, items, "СДЭК")!);
  assert.equal(url.protocol, "mailto:");
  assert.equal(url.pathname, order.email);
  assert.deepEqual([...url.searchParams.keys()], ["subject", "body"]);
  assert.match(url.searchParams.get("subject")!, /№ABC12345/);
  const body = url.searchParams.get("body")!;
  assert.ok(body.includes("Здравствуйте, Анна!"));
  assert.ok(body.includes("A&B #1 + 50% × 2 (упаковка)"));
  assert.ok(body.includes("900 ₽"));
  assert.ok(body.includes("СДЭК"));
  assert.ok(!body.includes(order.adminNote));
});

test("Быстрый заказ содержит товар без фиктивной суммы и доставки", () => {
  const url = new URL(orderMailto({ ...order, source: "quick-order", total: 0 }, items)!);
  const body = url.searchParams.get("body")!;
  assert.ok(body.includes(items[0].productName));
  assert.doesNotMatch(body, /₽|Доставка/);
});

test("Для пустого адреса и нескольких получателей ссылка не создаётся", () => {
  for (const email of ["", "invalid", "a@example.org,b@example.org", "a@example.org?cc=b@example.org"]) {
    assert.equal(orderMailto({ ...order, email }, []), null);
  }
});
