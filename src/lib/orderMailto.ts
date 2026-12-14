interface OrderContact {
  id: string;
  email: string;
  name: string;
  createdAt: string;
  source: "checkout" | "quick-order";
  total: number;
}

export function orderMailto(
  order: OrderContact,
  items: { productName: string; quantity: number; isPack: boolean }[],
  delivery?: string,
) {
  const email = order.email?.trim();
  if (!email || !/^[\p{L}\d._+'-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)+$/u.test(email)) return null;

  const number = order.id.slice(0, 8).toUpperCase();
  const date = new Date(order.createdAt).toLocaleDateString("ru-RU");
  const subject = `Заказ №${number} от ${date} — hittabak`;
  const name = order.name.trim();
  const lines = [
    name ? `Здравствуйте, ${name}!` : "Здравствуйте!",
    "",
    `Пишем по поводу вашего заказа №${number} от ${date}.`,
    "",
  ];
  for (const item of items) {
    if (item?.productName && item.quantity > 0) {
      lines.push(`${item.productName} × ${item.quantity}${item.isPack ? " (упаковка)" : ""}`);
    }
  }
  if (order.source === "checkout") {
    lines.push(`Итого: ${order.total.toLocaleString("ru-RU")} ₽`);
    if (delivery) lines.push(`Доставка: ${delivery}`);
  }
  lines.push("", "С уважением,", "команда hittabak");
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join("\r\n"))}`;
}
