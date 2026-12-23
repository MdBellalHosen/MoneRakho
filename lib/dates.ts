import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

/**
 * Dates in this app are plain calendar dates ("2026-12-30") and local times ("19:00").
 * Strings in this form sort correctly, so they can be compared with < and >.
 */
export type LocalDate = string;
export type LocalTime = string;

const DAY = 86_400_000;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const pad = (n: number) => String(n).padStart(2, "0");

export function makeDate(year: number, month: number, day: number): LocalDate {
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function parts(date: LocalDate) {
  const [year, month, day] = date.split("-").map(Number);
  return { year, month, day };
}

function toUtcMs(date: LocalDate) {
  const { year, month, day } = parts(date);
  return Date.UTC(year, month - 1, day);
}

function fromUtcMs(ms: number): LocalDate {
  return new Date(ms).toISOString().slice(0, 10);
}

/** True only for dates that exist, so "2026-02-30" is rejected. */
export function isLocalDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const { year, month, day } = parts(value);
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

export function isLocalTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return fromUtcMs(toUtcMs(date) + days * DAY);
}

/** Days from a to b. Positive when b is later. */
export function diffDays(a: LocalDate, b: LocalDate): number {
  return Math.round((toUtcMs(b) - toUtcMs(a)) / DAY);
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(date: LocalDate): number {
  return new Date(toUtcMs(date)).getUTCDay();
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function startOfMonth(date: LocalDate): LocalDate {
  return `${date.slice(0, 7)}-01`;
}

/** Moves by whole months. The 31st becomes the last day of a shorter month. */
export function addMonths(date: LocalDate, months: number): LocalDate {
  const { year, month, day } = parts(date);
  const index = year * 12 + (month - 1) + months;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  return makeDate(y, m, Math.min(day, daysInMonth(y, m)));
}

export function startOfWeek(date: LocalDate, weekStart: number): LocalDate {
  return addDays(date, -((weekday(date) - weekStart + 7) % 7));
}

/** Always six weeks, so the calendar keeps the same height in every month. */
export function monthGrid(date: LocalDate, weekStart: number): LocalDate[] {
  const first = startOfWeek(startOfMonth(date), weekStart);
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}

export function weekdayNames(weekStart: number): string[] {
  return Array.from({ length: 7 }, (_, i) => WEEKDAYS[(weekStart + i) % 7]);
}

// ───────────── Time zones ─────────────

/** The exact moment of a local date and time in the given zone. */
export function toInstant(date: LocalDate, time: LocalTime, timezone: string): Date {
  return fromZonedTime(`${date}T${time}:00`, timezone);
}

export function localNow(now: Date, timezone: string): { date: LocalDate; time: LocalTime } {
  return {
    date: formatInTimeZone(now, timezone, "yyyy-MM-dd"),
    time: formatInTimeZone(now, timezone, "HH:mm"),
  };
}

// ───────────── Display ─────────────

export const monthName = (date: LocalDate) => MONTHS[parts(date).month - 1];
export const weekdayName = (date: LocalDate) => WEEKDAYS[weekday(date)];
/** "Monday and Thursday" */
export const listWeekdays = (days: number[]) =>
  new Intl.ListFormat("en-GB").format(days.map((d) => WEEKDAYS[d]));

/** "Wed 30 Dec" */
export function shortDate(date: LocalDate): string {
  return `${weekdayName(date).slice(0, 3)} ${parts(date).day} ${monthName(date).slice(0, 3)}`;
}

/** "Wednesday 30 December 2026" */
export function longDate(date: LocalDate): string {
  return `${weekdayName(date)} ${parts(date).day} ${monthName(date)} ${parts(date).year}`;
}

/** "7:00 PM" */
export function displayTime(time: LocalTime): string {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(m)} ${h < 12 ? "AM" : "PM"}`;
}

/** "today", "tomorrow", "yesterday", "in 8 days", "3 days ago" */
export function relativeDay(date: LocalDate, today: LocalDate): string {
  const n = diffDays(today, date);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}
