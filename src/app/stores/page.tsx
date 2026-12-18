import type { Metadata } from "next";
import Link from "next/link";
import Header from "@/components/Header";
import Footer from "@/components/Footer";

const title = "Как мы работаем — hittabak";
const description = "Как hittabak принимает обращения, изучает спрос и поддерживает связь с клиентами.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "https://hittabak.ru/stores" },
  openGraph: { title, description, locale: "ru_RU", type: "website", url: "https://hittabak.ru/stores" },
};

export default function StoresPage() {
  return (
    <>
      <Header />
      <main className="flex-1 pb-16 lg:pb-0">
        <div className="max-w-4xl mx-auto px-4 py-10 sm:py-14">
          <h1 className="font-heading text-3xl sm:text-4xl font-extrabold text-text-dark mb-4">Как мы работаем</h1>
          <p className="text-text-gray mb-8">Мы работаем дистанционно и принимаем обращения через сайт. Напишите нам, если у вас есть вопрос, отзыв или пожелание.</p>

          <div className="grid gap-4 sm:grid-cols-2 mb-8">
            <section className="rounded-xl border border-border bg-white p-5">
              <h2 className="font-bold mb-2">Обратная связь</h2>
              <p className="text-sm text-text-gray">Расскажите, что вас интересует. Мы читаем обращения, отвечаем на вопросы и учитываем ваши пожелания, когда изучаем спрос.</p>
            </section>
            <section className="rounded-xl border border-border bg-white p-5">
              <h2 className="font-bold mb-2">Склад и корреспонденция</h2>
              <p className="text-sm text-text-gray">Склад используется для хранения. Складочная улица, 1с18 — адрес для корреспонденции. Заказы по этому адресу не принимаются и не выдаются.</p>
            </section>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <Link href="/contacts#feedback" className="inline-block rounded-xl bg-accent px-5 py-3 font-bold text-white hover:bg-accent-dark">Написать нам</Link>
            <Link href="/contacts#newsletter" className="text-primary hover:underline">Подписаться на новости</Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
