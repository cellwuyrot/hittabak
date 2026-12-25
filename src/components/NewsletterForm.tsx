"use client";

import { useState } from "react";

export default function NewsletterForm() {
  const [status, setStatus] = useState<"idle" | "sending" | "saved" | "error">("idle");

  async function subscribe(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setStatus("sending");
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "subscribe", email: data.get("email"), consent: data.get("consent") === "on" }),
      });
      setStatus(response.ok ? "saved" : "error");
    } catch {
      setStatus("error");
    }
  }

  if (status === "saved") return <p role="status">Вы подписались на новости hittabak.</p>;

  return (
    <form onSubmit={subscribe} className="space-y-3">
      <label className="block text-sm font-medium">
        Email для рассылки
        <input name="email" type="email" autoComplete="email" maxLength={254} required
          className="mt-1 block w-full rounded-xl border border-border px-4 py-3" />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input name="consent" type="checkbox" required className="mt-1" />
        <span>Соглашаюсь получать рассылку hittabak на указанный email. <a href="/privacy" className="text-primary underline">Политика конфиденциальности</a></span>
      </label>
      <button disabled={status === "sending"} className="rounded-xl bg-accent px-5 py-3 font-bold text-white disabled:opacity-50">
        {status === "sending" ? "Сохраняем…" : "Подписаться"}
      </button>
      {status === "error" && <p role="alert" className="text-danger text-sm">Подписка не сохранена. Проверьте данные или попробуйте позже.</p>}
    </form>
  );
}
