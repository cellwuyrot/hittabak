"use client";

import { useEffect, useState, type FormEvent } from "react";
import { adminRequest } from "./adminRequest";

type Contact = { name: string; phone: string; email: string };
type ContactPage = { contacts: Contact[]; hasNext: boolean };
type ListResult = { data: ContactPage; error?: never } | { data?: never; error: string };

export default function ClientContactsPanel({ token }: { token: string }) {
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<ListResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    adminRequest<ContactPage>(`/api/admin/client-contacts?page=${page}`, token, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setResult({ data }); })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setResult({ error: error instanceof Error ? error.message : "Не удалось загрузить список" });
      });
    return () => controller.abort();
  }, [page, revision, token]);

  function navigate(nextPage: number) {
    if (nextPage === page) return;
    setResult(null);
    setPage(nextPage);
  }

  async function addContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    setSaving(true);
    setNotice(null);
    try {
      await adminRequest("/api/admin/client-contacts", token, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      form.reset();
      setNotice({ text: "Клиент добавлен", error: false });
      setResult(null);
      setPage(1);
      setRevision((value) => value + 1);
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : "Не удалось добавить клиента", error: true });
    } finally {
      setSaving(false);
    }
  }

  const inputStyle = "mt-1 w-full rounded-lg border border-border px-3 py-2 text-text-dark";
  return (
    <section className="space-y-4 rounded-xl border border-border bg-bg-white p-5">
      <h2 className="font-bold text-text-dark">Список клиентов</h2>
      <form onSubmit={addContact} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm">Имя<input name="name" required maxLength={150} className={inputStyle} /></label>
          <label className="text-sm">Телефон<input name="phone" type="tel" required maxLength={40} className={inputStyle} /></label>
          <label className="text-sm">Email<input name="email" type="email" required maxLength={254} className={inputStyle} /></label>
        </div>
        <button disabled={saving} className="rounded-lg bg-primary px-4 py-2 text-sm text-white disabled:opacity-50">
          {saving ? "Добавляем…" : "Добавить клиента"}
        </button>
        {notice && <p role={notice.error ? "alert" : "status"} className={notice.error ? "text-sm text-danger" : "text-sm text-success"}>{notice.text}</p>}
      </form>
      {!result && <p role="status" className="text-sm text-text-gray">Загрузка…</p>}
      {result?.error && <p role="alert" className="text-sm text-danger">{result.error}</p>}
      {result?.data?.contacts.length === 0 && <p className="text-sm text-text-gray">В списке пока нет клиентов.</p>}
      {result?.data && result.data.contacts.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-text-gray">
              <tr><th scope="col" className="p-2">Имя</th><th scope="col" className="p-2">Телефон</th><th scope="col" className="p-2">Email</th></tr>
            </thead>
            <tbody>
              {result.data.contacts.map((contact) => (
                <tr key={contact.email || contact.phone} className="border-t border-border">
                  <td className="p-2">{contact.name || "—"}</td>
                  <td className="p-2 whitespace-nowrap">{contact.phone || "—"}</td>
                  <td className="p-2">{contact.email || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {result && (page > 1 || result.data?.hasNext) && (
        <nav aria-label="Страницы списка клиентов" className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <button type="button" disabled={page === 1} onClick={() => navigate(page - 1)} className="rounded-lg border border-border px-3 py-2 disabled:opacity-40">Назад</button>
          <span>Страница {page}</span>
          <button type="button" disabled={!result.data?.hasNext} onClick={() => navigate(page + 1)} className="rounded-lg border border-border px-3 py-2 disabled:opacity-40">Далее</button>
        </nav>
      )}
    </section>
  );
}
