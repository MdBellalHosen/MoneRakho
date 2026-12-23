import { FOLLOW_UP_DAYS, HORIZON_DAYS, MAX_DAYS_BEFORE } from "../config";
import { addDays, localNow, toInstant } from "../dates";
import type { Tx } from "../db";
import type { Prisma } from "../generated/prisma/client";
import { isOccurrence, nextOccurrence, occurrencesBetween } from "../recurrence";
import type { ReminderRuleInput } from "../schemas";
import { remindAt, usefulUntil, type Clock } from "./rules";

const include = { rules: true, exceptions: true, done: true } as const;

async function load(tx: Tx, eventId: string) {
  const event = await tx.event.findUnique({ where: { id: eventId }, include });
  return event && { ...event, exceptions: event.exceptions.map((e) => e.occurrenceDate) };
}
type LoadedEvent = NonNullable<Awaited<ReturnType<typeof load>>>;

type StoredRule = LoadedEvent["rules"][number];
export const toRuleInput = (r: Pick<StoredRule, "kind" | "daysBefore" | "timeOfDay" | "minutesBefore">): ReminderRuleInput =>
  r.kind === "DAYS"
    ? { kind: "DAYS", daysBefore: r.daysBefore ?? 0, timeOfDay: r.timeOfDay }
    : { kind: "MINUTES", minutesBefore: r.minutesBefore ?? 60 };

function buildRows(event: LoadedEvent, clock: Clock, now: Date, alsoKeep: Set<string>) {
  const today = localNow(now, clock.timezone).date;
  // One-time events get their reminders at once, however far away they are.
  const until = event.repeat === "NONE" ? event.startDate : addDays(today, HORIZON_DAYS + MAX_DAYS_BEFORE);
  const from = event.untilDone ? addDays(today, -FOLLOW_UP_DAYS) : today;
  const done = new Set(event.done.map((d) => d.occurrenceDate));
  const wanted = (at: Date) => at > now || alsoKeep.has(at.toISOString());

  return occurrencesBetween(event, from, until).filter((date) => !done.has(date)).flatMap((date) => {
    const before = event.rules.flatMap((rule) => {
      const at = remindAt(toRuleInput(rule), event, date, clock);
      if (!at || at >= usefulUntil(event, date, clock.timezone) || !wanted(at)) return [];
      return [{ eventId: event.id, ruleId: rule.id, occurrenceDate: date, remindAt: at, followUp: null as number | null }];
    });
    if (!event.untilDone) return before;

    // The next date of a repeating event has its own reminders, so stop there.
    const next = event.repeat === "NONE" ? null : nextOccurrence(event, addDays(date, 1));
    const after = Array.from({ length: FOLLOW_UP_DAYS }, (_, i) => i + 1).flatMap((followUp) => {
      const day = addDays(date, followUp);
      const at = toInstant(day, clock.defaultTime, clock.timezone);
      if ((next && day >= next) || !wanted(at)) return [];
      return [{ eventId: event.id, ruleId: null, occurrenceDate: date, remindAt: at, followUp }];
    });
    return [...before, ...after];
  });
}

/**
 * Rebuilds the waiting reminders of one event. Call it inside the transaction that changes the event.
 * Reminders already sent are never touched.
 */
export async function syncEventReminders(tx: Tx, eventId: string, clock: Clock, now = new Date()) {
  const waiting = await tx.reminder.findMany({ where: { eventId, status: "PENDING" } });
  const event = await load(tx, eventId);
  if (!event || event.deletedAt) {
    await tx.reminder.deleteMany({ where: { eventId, status: "PENDING" } });
    return [];
  }

  // A reminder that is due but not sent yet must survive an edit made in that same moment.
  const overdue = new Set(waiting.filter((r) => !r.isSnooze && r.remindAt <= now).map((r) => r.remindAt.toISOString()));
  const oldSnoozes = waiting
    .filter((r) => r.isSnooze && (!isOccurrence(event, r.occurrenceDate) || event.done.some((d) => d.occurrenceDate === r.occurrenceDate)))
    .map((r) => r.id);

  await tx.reminder.deleteMany({
    where: { eventId, status: "PENDING", OR: [{ isSnooze: false }, { id: { in: oldSnoozes } }] },
  });
  const rows = buildRows(event, clock, now, overdue);
  await tx.reminder.createMany({ data: rows, skipDuplicates: true });
  return rows;
}

/** Adds the missing future reminders of every matching event. */
export async function createReminders(tx: Tx, where: Prisma.EventWhereInput, clock: Clock, now = new Date()) {
  const events = await tx.event.findMany({ where: { ...where, deletedAt: null }, include });
  const rows = events.flatMap((event) =>
    buildRows({ ...event, exceptions: event.exceptions.map((e) => e.occurrenceDate) }, clock, now, new Set()),
  );
  if (rows.length === 0) return 0;
  return (await tx.reminder.createMany({ data: rows, skipDuplicates: true })).count;
}

/** Adds reminders for repeating events as new dates come within the horizon. */
export const extendRepeatingEvents = (tx: Tx, clock: Clock, now = new Date()) =>
  createReminders(tx, { repeat: { not: "NONE" } }, clock, now);
