import {
  addDays, diffDays, displayTime, localNow, relativeDay, shortDate, toInstant,
  type LocalDate, type LocalTime,
} from "../dates";
import { FOLLOW_UP_DAYS } from "../config";
import type { ReminderRuleInput } from "../schemas";

/** Pure rules, used by both the server and the event form. No database here. */

export interface Timing {
  allDay: boolean;
  startTime?: LocalTime | null;
}

export interface Clock {
  timezone: string;
  defaultTime: LocalTime;
}

/** After this moment a reminder is useless: the start, or the end of an all-day event's day. */
export function usefulUntil(event: Timing, date: LocalDate, timezone: string): Date {
  return !event.allDay && event.startTime
    ? toInstant(date, event.startTime, timezone)
    : toInstant(addDays(date, 1), "00:00", timezone);
}

/** The last moment to remind. Events that need to be done can still use it after their date. */
export const lastCall = (event: Timing & { untilDone?: boolean }, date: LocalDate, timezone: string): Date =>
  event.untilDone ? toInstant(addDays(date, FOLLOW_UP_DAYS + 1), "00:00", timezone) : usefulUntil(event, date, timezone);

/** When a reminder must be sent. Null if the rule does not fit the event. */
export function remindAt(rule: ReminderRuleInput, event: Timing, date: LocalDate, clock: Clock): Date | null {
  if (rule.kind === "DAYS")
    return toInstant(addDays(date, -rule.daysBefore), rule.timeOfDay || clock.defaultTime, clock.timezone);
  if (event.allDay || !event.startTime) return null;
  return new Date(toInstant(date, event.startTime, clock.timezone).getTime() - rule.minutesBefore * 60_000);
}

export type PlanState = "ok" | "past" | "too-late";
export interface PlannedReminder {
  rule: ReminderRuleInput;
  at: Date | null;
  /** past: the time has gone. too-late: it would arrive after the event starts. */
  state: PlanState;
}

export function planReminders(
  rules: ReminderRuleInput[], event: Timing, date: LocalDate, clock: Clock, now: Date,
): PlannedReminder[] {
  const limit = usefulUntil(event, date, clock.timezone);
  return rules
    .map((rule): PlannedReminder => {
      const at = remindAt(rule, event, date, clock);
      if (!at || at >= limit) return { rule, at, state: "too-late" };
      return { rule, at, state: at <= now ? "past" : "ok" };
    })
    .sort((a, b) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0));
}

export function describeRule(rule: ReminderRuleInput, defaultTime: LocalTime): string {
  if (rule.kind === "MINUTES") {
    const { minutesBefore: m } = rule;
    if (m % 60 !== 0) return `${m} minutes before`;
    return m === 60 ? "1 hour before" : `${m / 60} hours before`;
  }
  const time = displayTime(rule.timeOfDay || defaultTime);
  if (rule.daysBefore === 0) return `Same day, ${time}`;
  if (rule.daysBefore === 7) return `1 week before, ${time}`;
  return `${rule.daysBefore} ${rule.daysBefore === 1 ? "day" : "days"} before, ${time}`;
}

/** "Mon 28 Dec, 9:00 AM" */
export function describeInstant(at: Date, timezone: string): string {
  const local = localNow(at, timezone);
  return `${shortDate(local.date)}, ${displayTime(local.time)}`;
}

/** "Mon 28 Dec and Tue 29 Dec, 9:00 AM", or full times when they differ. */
export function describeInstants(list: Date[], timezone: string): string {
  const local = list.map((at) => localNow(at, timezone));
  const sameTime = local.every((l) => l.time === local[0].time);
  const labels = local.map((l) => (sameTime ? shortDate(l.date) : `${shortDate(l.date)}, ${displayTime(l.time)}`));
  const joined = labels.length < 2 ? labels.join("") : `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
  return sameTime && local.length ? `${joined}, ${displayTime(local[0].time)}` : joined;
}

export interface ReminderMessage {
  title: string;
  body: string;
}

/** Text is made from the time of sending, so a late reminder still says the right number of days. */
export function buildMessage(
  event: Timing & { title: string; location?: string | null }, date: LocalDate, timezone: string, now: Date,
): ReminderMessage {
  const today = localNow(now, timezone).date;
  const timed = !event.allDay && event.startTime ? event.startTime : null;
  let when = relativeDay(date, today);
  if (timed && diffDays(today, date) === 0) {
    const minutes = Math.max(1, Math.round((toInstant(date, timed, timezone).getTime() - now.getTime()) / 60_000));
    if (minutes <= 90) when = minutes >= 55 && minutes <= 65 ? "in 1 hour" : `in ${minutes} minutes`;
  }
  const time = timed ? displayTime(timed) : "all day";
  return {
    title: `${event.title}, ${when}`,
    body: `${shortDate(date)}, ${time}${event.location ? `. ${event.location}` : ""}`,
  };
}

/** For an event whose date has passed and that is not marked as done. */
export function buildNotDoneMessage(event: { title: string }, date: LocalDate, timezone: string, now: Date): ReminderMessage {
  const today = localNow(now, timezone).date;
  const last = diffDays(date, today) >= FOLLOW_UP_DAYS;
  return {
    title: `Not done yet: ${event.title}`,
    body: `It was ${relativeDay(date, today)}, ${shortDate(date)}. ${last ? "This is the last reminder. " : ""}Open it and tap Mark as done.`,
  };
}
