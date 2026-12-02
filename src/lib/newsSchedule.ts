export const NEWS_TIME_ZONE = "Europe/Moscow";
export const NEWS_PUBLICATION_HOUR = 16;

type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

function getZonedParts(date: Date, timeZone = NEWS_TIME_ZONE): ZonedParts {
  const values = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      calendar: "iso8601",
      numberingSystem: "latn",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );

  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
    second: Number(values.second),
  };
}

function zonedDateTimeToUtc(
  parts: Pick<ZonedParts, "year" | "month" | "day" | "hour" | "minute">,
  timeZone = NEWS_TIME_ZONE,
): Date {
  const targetAsUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, 0);
  let candidate = targetAsUtc;

  // Recalculate the zone offset rather than assuming Moscow's current UTC offset.
  for (let attempt = 0; attempt < 4; attempt++) {
    const actual = getZonedParts(new Date(candidate), timeZone);
    const actualAsUtc = Date.UTC(
      actual.year,
      actual.month - 1,
      actual.day,
      actual.hour,
      actual.minute,
      actual.second,
    );
    const correction = targetAsUtc - actualAsUtc;
    candidate += correction;
    if (correction === 0) break;
  }

  return new Date(candidate);
}

export function nextMoscowPublicationAt(now = new Date()): Date {
  const local = getZonedParts(now);
  const todayAtFour = zonedDateTimeToUtc({
    year: local.year,
    month: local.month,
    day: local.day,
    hour: NEWS_PUBLICATION_HOUR,
    minute: 0,
  });

  if (todayAtFour.getTime() > now.getTime()) return todayAtFour;

  const nextCalendarDay = new Date(Date.UTC(local.year, local.month - 1, local.day + 1));
  const nextDate = {
    year: nextCalendarDay.getUTCFullYear(),
    month: nextCalendarDay.getUTCMonth() + 1,
    day: nextCalendarDay.getUTCDate(),
  };

  return zonedDateTimeToUtc({
    ...nextDate,
    hour: NEWS_PUBLICATION_HOUR,
    minute: 0,
  });
}

export function moscowCalendarDayBounds(now = new Date()): { start: Date; end: Date } {
  const local = getZonedParts(now);
  const start = zonedDateTimeToUtc({
    year: local.year,
    month: local.month,
    day: local.day,
    hour: 0,
    minute: 0,
  });
  const nextCalendarDay = new Date(Date.UTC(local.year, local.month - 1, local.day + 1));
  const nextDate = {
    year: nextCalendarDay.getUTCFullYear(),
    month: nextCalendarDay.getUTCMonth() + 1,
    day: nextCalendarDay.getUTCDate(),
  };
  const end = zonedDateTimeToUtc({ ...nextDate, hour: 0, minute: 0 });

  return { start, end };
}

export function formatMoscowDateTime(date: Date): string {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: NEWS_TIME_ZONE,
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}