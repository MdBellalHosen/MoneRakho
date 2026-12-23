import { addDays, daysInMonth, diffDays, makeDate, parts, weekday, type LocalDate } from "./dates";

export type RepeatKind = "NONE" | "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";

export interface Repeating {
  startDate: LocalDate;
  repeat: RepeatKind;
  repeatUntil?: LocalDate | null;
  /** Weekdays of a weekly event, 0 = Sunday. Empty means the weekday of startDate. */
  repeatDays?: number[] | null;
  /** Day of the month the event belongs to, for example 31 */
  anchorDay?: number | null;
  /** Dates removed with "this one only" */
  exceptions?: LocalDate[];
}

const MAX_RESULTS = 1000;

/**
 * Every date the event falls on between `from` and `to`, both included.
 * Monthly events on the 31st use the last day of shorter months, and yearly events
 * on 29 February use 28 February in normal years.
 */
export function occurrencesBetween(event: Repeating, from: LocalDate, to: LocalDate): LocalDate[] {
  const last = event.repeatUntil && event.repeatUntil < to ? event.repeatUntil : to;
  const first = event.startDate > from ? event.startDate : from;
  if (first > last) return [];

  const removed = new Set(event.exceptions ?? []);
  const result: LocalDate[] = [];
  const push = (date: LocalDate) => {
    if (date >= first && date <= last && !removed.has(date)) result.push(date);
  };

  if (event.repeat === "NONE") {
    push(event.startDate);
    return result;
  }

  if (event.repeat === "WEEKLY" && event.repeatDays?.length) {
    const days = new Set(event.repeatDays);
    for (let date = first; date <= last && result.length < MAX_RESULTS; date = addDays(date, 1))
      if (days.has(weekday(date))) push(date);
    return result;
  }

  if (event.repeat === "DAILY" || event.repeat === "WEEKLY") {
    const step = event.repeat === "DAILY" ? 1 : 7;
    const skip = Math.ceil(diffDays(event.startDate, first) / step);
    let date = addDays(event.startDate, skip * step);
    while (date <= last && result.length < MAX_RESULTS) {
      push(date);
      date = addDays(date, step);
    }
    return result;
  }

  const start = parts(event.startDate);
  const anchor = event.anchorDay ?? start.day;
  let { year, month } = parts(first);
  if (event.repeat === "YEARLY") month = start.month;

  while (result.length < MAX_RESULTS) {
    const date = makeDate(year, month, Math.min(anchor, daysInMonth(year, month)));
    if (date > last) break;
    push(date);
    if (event.repeat === "YEARLY" || month === 12) year += 1;
    if (event.repeat === "MONTHLY") month = month === 12 ? 1 : month + 1;
  }
  return result;
}

/** The first date on or after `from`, looking up to ten years ahead. */
export function nextOccurrence(event: Repeating, from: LocalDate): LocalDate | null {
  if (event.repeat === "NONE") return occurrencesBetween(event, from, event.startDate)[0] ?? null;
  const begin = event.startDate > from ? event.startDate : from;
  // Look in growing steps, so a daily event does not build ten years of dates.
  for (const days of [31, 400, 3700]) {
    const found = occurrencesBetween(event, begin, addDays(begin, days))[0];
    if (found) return found;
  }
  return null;
}

export function isOccurrence(event: Repeating, date: LocalDate): boolean {
  return occurrencesBetween(event, date, date).length === 1;
}
