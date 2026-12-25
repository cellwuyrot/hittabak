"use client";

import { useEffect, useState } from "react";
import { adminRequest } from "./adminRequest";

type MailSummary = { id: string; from: string; subject: string; createdAt: string };
type MailPage = { messages: MailSummary[]; nextCursor: string | null };
type MailDetails = MailSummary & { to: string[]; text: string | null; html: string; attachments: string[] };
type Result<T> = { data: T; error?: never } | { data?: never; error: string };

function formatDate(value: string) {
  return new Date(value).toLocaleString("ru-RU");
}

export default function MailInbox({ token }: { token: string }) {
  const [cursors, setCursors] = useState<string[]>([]);
  const [revision, setRevision] = useState(0);
  const [list, setList] = useState<Result<MailPage> | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [details, setDetails] = useState<Result<MailDetails> | null>(null);
  const cursor = cursors.at(-1);

  useEffect(() => {
    const controller = new AbortController();
    const query = cursor ? `?after=${encodeURIComponent(cursor)}` : "";
    adminRequest<MailPage>(`/api/admin/mail/inbox${query}`, token, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setList({ data }); })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setList({ error: error instanceof Error ? error.message : "Не удалось загрузить письма" });
      });
    return () => controller.abort();
  }, [cursor, revision, token]);

  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    adminRequest<MailDetails>(`/api/admin/mail/inbox?id=${encodeURIComponent(selectedId)}`, token, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setDetails({ data }); })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setDetails({ error: error instanceof Error ? error.message : "Не удалось открыть письмо" });
      });
    return () => controller.abort();
  }, [selectedId, token]);

  function showPage(next: string[]) {
    setList(null);
    setCursors(next);
  }

  const buttonStyle = "rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-40";
  const message = details?.data;
  return (
    <section className="space-y-4 rounded-xl border border-border bg-bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-text-dark">Входящие</h2>
        {selectedId ? (
          <button type="button" className={buttonStyle} onClick={() => { setSelectedId(null); setDetails(null); }}>К списку писем</button>
        ) : (
          <button type="button" className={buttonStyle} disabled={!list} onClick={() => { showPage([]); setRevision((value) => value + 1); }}>Обновить</button>
        )}
      </div>
      {selectedId ? (
        <article className="space-y-3 break-words">
          {!details && <p role="status" className="text-sm text-text-gray">Загрузка письма…</p>}
          {details?.error && <p role="alert" className="text-sm text-danger">{details.error}</p>}
          {message && (
            <>
              <h3 className="text-lg font-semibold">{message.subject || "Без темы"}</h3>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm text-text-gray">
                <dt>От</dt><dd>{message.from}</dd>
                <dt>Кому</dt><dd>{message.to.join(", ")}</dd>
                <dt>Получено</dt><dd>{formatDate(message.createdAt)}</dd>
              </dl>
              {message.text?.trim() ? (
                <p className="whitespace-pre-wrap rounded-lg bg-bg-light p-4 text-sm">{message.text}</p>
              ) : message.html ? (
                <iframe title="Текст письма" sandbox="" className="h-80 w-full rounded-lg border border-border"
                  srcDoc={`<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'"><meta name="viewport" content="width=device-width">${message.html}`} />
              ) : <p className="text-sm text-text-gray">В письме нет текста.</p>}
              {message.attachments.length > 0 && (
                <div className="text-sm text-text-gray">
                  <p className="font-medium">Вложения</p>
                  <ul className="list-inside list-disc">{message.attachments.map((name, index) => <li key={index}>{name}</li>)}</ul>
                </div>
              )}
            </>
          )}
        </article>
      ) : (
        <>
          {!list && <p role="status" className="text-sm text-text-gray">Загрузка писем…</p>}
          {list?.error && <p role="alert" className="text-sm text-danger">{list.error}</p>}
          {list?.data?.messages.length === 0 && <p className="text-sm text-text-gray">Входящих писем пока нет.</p>}
          {list?.data && list.data.messages.length > 0 && (
            <ul className="divide-y divide-border">
              {list.data.messages.map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => setSelectedId(item.id)}
                    className="flex w-full flex-wrap justify-between gap-x-3 gap-y-1 rounded-lg px-3 py-3 text-left hover:bg-bg-light">
                    <span className="min-w-0 break-words">
                      <strong className="block text-sm">{item.subject || "Без темы"}</strong>
                      <span className="text-sm text-text-gray">{item.from}</span>
                    </span>
                    <span className="text-xs text-text-gray">{formatDate(item.createdAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {list && (cursors.length > 0 || list.data?.nextCursor) && (
            <nav aria-label="Страницы входящих писем" className="flex justify-between gap-2">
              <button type="button" className={buttonStyle} disabled={!cursors.length} onClick={() => showPage(cursors.slice(0, -1))}>Назад</button>
              <button type="button" className={buttonStyle} disabled={!list.data?.nextCursor} onClick={() => {
                if (list.data?.nextCursor) showPage([...cursors, list.data.nextCursor]);
              }}>Далее</button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
