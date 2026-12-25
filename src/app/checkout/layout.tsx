import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Оформление заказа — hittabak",
  description: "Оформите заказ в интернет-магазине hittabak. Доставка по Москве и МО.",
  robots: { index: false, follow: true },
  alternates: { canonical: null },
};

export default function CheckoutLayout({ children }: { children: React.ReactNode }) {
  return children;
}
