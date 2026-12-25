"use client";

import { useEffect, useState } from "react";

export default function TelegramContact({ className }: { className?: string }) {
  const [url, setUrl] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/settings", { signal: controller.signal })
      .then(async (response) => response.ok ? response.json() : null)
      .then((settings) => {
        if (typeof settings?.managerTelegram === "string" && settings.managerTelegram) {
          setUrl("https://t.me/" + settings.managerTelegram);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  if (!url) return null;

  return <a className={className ?? "text-primary hover:underline"} href={url} target="_blank" rel="nofollow noopener noreferrer">Telegram менеджера</a>;
}
