"use client";

import { useState } from "react";

export default function NewsletterSettings({ headers }: { headers: HeadersInit }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function exportSubscribers() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/newsletter", { headers });
      if (!response.ok) throw new Error();
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "newsletter.csv";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setMessage("Не удалось выгрузить подписчиков.");
    } finally {
      setBusy(false);
    }
  }

  async function unsubscribe(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/newsletter", {
        method: "DELETE",
        headers,
        body: JSON.stringify({ email }),
      });
      if (!response.ok) throw new Error();
      const result = await response.json();
      setMessage(result.removed ? "Подписка отменена." : "Адреса нет в списке подписчиков.");
      setEmail("");
    } catch {
      setMessage("Не удалось отменить подписку.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="bg-bg-white rounded-xl border border-border p-5 space-y-4">
      <h2 className="font-bold text-text-dark">Подписчики рассылки</h2>
      <button type="button" disabled={busy} onClick={exportSubscribers} className="text-primary hover:underline">
        Скачать CSV с адресами и датами подписки
      </button>
      <form onSubmit={unsubscribe} className="flex flex-wrap items-end gap-3">
        <label className="grow">
          <span className="block text-sm mb-1">Email для отмены подписки</span>
          <input type="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)}
            className="w-full border border-border rounded-lg px-3 py-2" />
        </label>
        <button disabled={busy} className="rounded-lg border border-border px-4 py-2">Отменить подписку</button>
      </form>
      {message && <p role="status" className="text-sm">{message}</p>}
    </section>
  );
}
