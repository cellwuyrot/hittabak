import test from "node:test";
import assert from "node:assert/strict";
import { moscowCalendarDayBounds, nextMoscowPublicationAt } from "../../src/lib/newsSchedule";

function moscowParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
  };
}

test("approval schedules the next future 16:00 in Moscow", () => {
  const beforePublication = new Date("2026-12-02T12:00:00.000Z");
  const sameDay = nextMoscowPublicationAt(beforePublication);
  assert.deepEqual(
    { ...moscowParts(sameDay) },
    { month: "12", year: "2026", day: "02", hour: "16", minute: "00" },
  );

  const atPublicationTime = new Date("2026-12-02T13:00:00.000Z");
  const nextDay = nextMoscowPublicationAt(atPublicationTime);
  assert.deepEqual(
    { ...moscowParts(nextDay) },
    { month: "12", year: "2026", day: "03", hour: "16", minute: "00" },
  );
});

test("Moscow calendar day bounds contain the scheduled publication time", () => {
  const now = new Date("2026-12-02T13:00:00.000Z");
  const scheduled = nextMoscowPublicationAt(now);
  const bounds = moscowCalendarDayBounds(scheduled);
  assert.ok(bounds.start.getTime() <= scheduled.getTime());
  assert.ok(scheduled.getTime() < bounds.end.getTime());
  assert.equal(moscowParts(bounds.start).day, "03");
});