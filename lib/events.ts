import { addDays, localNow, parts, type LocalDate } from "./dates";
import { db, type Tx } from "./db";
import type { Prisma } from "./generated/prisma/client";
import { ApiError } from "./http";
import { noteInclude, toNoteSummary } from "./notes";
import { isOccurrence, nextOccurrence, occurrencesBetween } from "./recurrence";
import { syncEventReminders, toRuleInput } from "./reminders/sync";
import type { EventInput, ReminderRuleInput, UndoDelete } from "./schemas";
import { clockFrom, getSettings } from "./settings";
import type { CategoryDto, EventDetailDto, OccurrenceDto, ReminderDto } from "./types";

const listInclude = { category: true, exceptions: true, done: true } satisfies Prisma.EventInclude;
type ListedEvent = Prisma.EventGetPayload<{ include: typeof listInclude }>;

const repeating = (e: ListedEvent) => ({ ...e, exceptions: e.exceptions.map((x) => x.occurrenceDate) });
/** The same event without the dates that are done. */
const open = (e: ListedEvent) => ({ ...e, exceptions: [...e.exceptions, ...e.done].map((x) => x.occurrenceDate) });

export function toOccurrence(e: ListedEvent, date: LocalDate): OccurrenceDto {
  return {
    id: e.id,
    date,
    title: e.title,
    allDay: e.allDay,
    startTime: e.startTime,
    endTime: e.endTime,
    location: e.location,
    repeat: e.repeat,
    repeatDays: e.repeatDays ?? [],
    category: e.category && (({ id, name, colorKey, icon }) => ({ id, name, colorKey, icon }) as CategoryDto)(e.category),
    done: e.done.some((d) => d.occurrenceDate === date),
    untilDone: e.untilDone,
  };
}

const byTime = (a: OccurrenceDto, b: OccurrenceDto) =>
  a.date.localeCompare(b.date) || (a.startTime ?? "").localeCompare(b.startTime ?? "") || a.title.localeCompare(b.title);

export async function listOccurrences(from: LocalDate, to: LocalDate, text?: string): Promise<OccurrenceDto[]> {
  const events = await db.event.findMany({
    where: {
      deletedAt: null,
      startDate: { lte: to },
      AND: [
        { OR: [{ repeat: { not: "NONE" } }, { startDate: { gte: from } }] },
        { OR: [{ repeatUntil: null }, { repeatUntil: { gte: from } }] },
        ...(text ? [textFilter(text)] : []),
      ],
    },
    include: listInclude,
  });
  return events.flatMap((e) => occurrencesBetween(repeating(e), from, to).map((d) => toOccurrence(e, d))).sort(byTime);
}

function textFilter(text: string): Prisma.EventWhereInput {
  const contains = { contains: text, mode: "insensitive" as const };
  return { OR: [{ title: contains }, { location: contains }, { description: contains }] };
}

/** Search result: each matching event once, at its next date, or its last date if it is over. */
export async function searchEvents(text: string, today: LocalDate, limit = 20): Promise<OccurrenceDto[]> {
  const events = await db.event.findMany({ where: { deletedAt: null, ...textFilter(text) }, include: listInclude, take: 100 });
  const found = events.flatMap((e) => {
    const event = repeating(e);
    const date =
      nextOccurrence(event, today) ??
      (e.repeat === "NONE" ? e.startDate : occurrencesBetween(event, addDays(today, -800), today).at(-1));
    return date ? [toOccurrence(e, date)] : [];
  });
  const upcoming = found.filter((o) => o.date >= today).sort(byTime);
  const past = found.filter((o) => o.date < today).sort(byTime).reverse();
  return [...upcoming, ...past].slice(0, limit);
}

/** Next events from this moment. An event that started earlier today, or is done, is not "next" any more. */
export async function nextEvents(count: number, now = new Date()): Promise<OccurrenceDto[]> {
  const settings = await getSettings();
  const { date: today, time } = localNow(now, settings.timezone);
  const events = await db.event.findMany({
    where: { deletedAt: null, OR: [{ repeat: { not: "NONE" } }, { startDate: { gte: today } }] },
    include: listInclude,
  });
  const over = (e: ListedEvent) => Boolean(e.startTime && (e.endTime ?? e.startTime) < time);
  return events
    .flatMap((e) => {
      const date = nextOccurrence(open(e), over(e) ? addDays(today, 1) : today);
      return date ? [toOccurrence(e, date)] : [];
    })
    .sort(byTime)
    .slice(0, count);
}

/** "Until done" events whose date passed in the last 30 days, newest first. */
export async function notDoneEvents(today: LocalDate): Promise<OccurrenceDto[]> {
  const events = await db.event.findMany({
    where: { deletedAt: null, untilDone: true, startDate: { lt: today } },
    include: listInclude,
  });
  return events
    .flatMap((e) => {
      const date = occurrencesBetween(repeating(e), addDays(today, -30), addDays(today, -1)).at(-1);
      if (!date || e.done.some((d) => d.occurrenceDate === date)) return [];
      // Today's date of a repeating event replaces the one that was missed.
      return e.repeat !== "NONE" && isOccurrence(repeating(e), today) ? [] : [toOccurrence(e, date)];
    })
    .sort((a, b) => byTime(b, a))
    .slice(0, 10);
}

export const toReminderDto = (r: Prisma.ReminderGetPayload<{ include: { event: true } }>): ReminderDto => ({
  id: r.id,
  eventId: r.eventId,
  eventTitle: r.event.title,
  date: r.occurrenceDate,
  at: (r.sentAt ?? r.remindAt).toISOString(),
  status: r.status,
  isSnooze: r.isSnooze,
  followUp: r.followUp,
  sentVia: r.sentVia,
  error: r.lastError,
});

export async function getEvent(id: string, date?: LocalDate): Promise<EventDetailDto> {
  const event = await db.event.findFirst({
    where: { id, deletedAt: null },
    include: { ...listInclude, rules: true, notes: { where: { deletedAt: null, archivedAt: null }, include: noteInclude } },
  });
  if (!event) throw new ApiError(404, "This event no longer exists");

  const r = repeating(event);
  const { date: today } = localNow(new Date(), (await getSettings()).timezone);
  const day = date && isOccurrence(r, date) ? date : (nextOccurrence(r, today) ?? event.startDate);
  const reminders = await db.reminder.findMany({
    where: { eventId: id, occurrenceDate: day },
    include: { event: true },
    orderBy: { remindAt: "asc" },
  });
  return {
    ...toOccurrence(event, day),
    description: event.description,
    startDate: event.startDate,
    repeatUntil: event.repeatUntil,
    isFirst: day === event.startDate,
    doneAt: event.done.find((d) => d.occurrenceDate === day)?.doneAt.toISOString() ?? null,
    rules: event.rules.map(toRuleInput),
    reminders: reminders.map(toReminderDto),
    notes: event.notes.map(toNoteSummary),
  };
}

// ───────────── Changes ─────────────

const needsAnchor = (repeat: string) => repeat === "MONTHLY" || repeat === "YEARLY";

function eventData(input: EventInput, anchorDay = parts(input.startDate).day) {
  const { reminders: _, ...data } = input;
  return { ...data, anchorDay: needsAnchor(input.repeat) ? anchorDay : null };
}

const ruleData = (rules: ReminderRuleInput[]) =>
  rules.map((r) =>
    r.kind === "DAYS"
      ? { kind: r.kind, daysBefore: r.daysBefore, timeOfDay: r.timeOfDay ?? null }
      : { kind: r.kind, minutesBefore: r.minutesBefore },
  );

async function checkCategory(tx: Tx, categoryId: string | null) {
  if (categoryId && !(await tx.category.findUnique({ where: { id: categoryId } })))
    throw new ApiError(400, "That category was deleted. Choose another one");
}

export async function createEvent(input: EventInput) {
  const clock = clockFrom(await getSettings());
  return db.$transaction(async (tx) => {
    await checkCategory(tx, input.categoryId);
    const event = await tx.event.create({
      data: { ...eventData(input), rules: { create: ruleData(input.reminders) } },
    });
    await syncEventReminders(tx, event.id, clock);
    return { id: event.id, date: event.startDate };
  });
}

/**
 * Changes an event. For a repeating event, `date` is the date the person opened:
 * "one" splits that date off as its own event, "future" starts a new series from it.
 */
export async function updateEvent(id: string, scope: "one" | "future", date: LocalDate, input: EventInput) {
  const clock = clockFrom(await getSettings());
  return db.$transaction(async (tx) => {
    const event = await tx.event.findFirst({ where: { id, deletedAt: null }, include: { exceptions: true } });
    if (!event) throw new ApiError(404, "This event no longer exists");
    await checkCategory(tx, input.categoryId);

    const series = { ...event, exceptions: event.exceptions.map((e) => e.occurrenceDate) };
    if (event.repeat !== "NONE" && !isOccurrence(series, date))
      throw new ApiError(409, "This date is no longer part of the event. Reload and try again");

    // Editing "31 January" while looking at 28 February must not turn the series into "the 28th".
    const sameDay = input.startDate === date && input.repeat === event.repeat;
    const anchor = sameDay && event.anchorDay ? event.anchorDay : undefined;

    if (event.repeat !== "NONE" && scope === "one") {
      await tx.eventException.create({ data: { eventId: id, occurrenceDate: date } });
      const single = await tx.event.create({
        data: {
          ...eventData({ ...input, repeat: "NONE", repeatUntil: null, repeatDays: [] }),
          rules: { create: ruleData(input.reminders) },
        },
      });
      if (single.startDate === date)
        await tx.eventDone.updateMany({ where: { eventId: id, occurrenceDate: date }, data: { eventId: single.id } });
      await syncEventReminders(tx, id, clock);
      await syncEventReminders(tx, single.id, clock);
      return { id: single.id, date: single.startDate };
    }

    const isFirst = event.repeat === "NONE" || occurrencesBetween(series, event.startDate, date).length === 1;
    if (isFirst) {
      await tx.reminderRule.deleteMany({ where: { eventId: id } });
      await tx.event.update({
        where: { id },
        data: { ...eventData(input, anchor), rules: { create: ruleData(input.reminders) } },
      });
      await syncEventReminders(tx, id, clock);
      return { id, date: input.startDate };
    }

    await tx.event.update({ where: { id }, data: { repeatUntil: addDays(date, -1) } });
    const next = await tx.event.create({
      data: {
        ...eventData(input, anchor),
        rules: { create: ruleData(input.reminders) },
        exceptions: sameDay
          ? { create: series.exceptions.filter((d) => d > date).map((occurrenceDate) => ({ occurrenceDate })) }
          : undefined,
      },
    });
    await tx.note.updateMany({ where: { eventId: id }, data: { eventId: next.id } });
    await tx.eventDone.updateMany({ where: { eventId: id, occurrenceDate: { gte: date } }, data: { eventId: next.id } });
    await syncEventReminders(tx, id, clock);
    await syncEventReminders(tx, next.id, clock);
    return { id: next.id, date: next.startDate };
  });
}

/**
 * Moves an event to another date and keeps everything else, used by dragging in the calendar.
 * For a repeating event only the dragged date moves.
 */
export async function moveEvent(id: string, date: LocalDate, to: LocalDate) {
  const event = await db.event.findFirst({ where: { id, deletedAt: null }, include: { rules: true } });
  if (!event) throw new ApiError(404, "This event no longer exists");
  const { title, description, location, categoryId, allDay, startTime, endTime, untilDone } = event;
  const moved = await updateEvent(id, "one", date, {
    title, description, location, categoryId, allDay, startTime, endTime, untilDone,
    startDate: to, repeat: "NONE", repeatUntil: null, repeatDays: [], reminders: event.rules.map(toRuleInput),
  });
  return { ...moved, split: event.repeat !== "NONE" };
}

/** Marks one date as done, which stops its reminders, or opens it again. */
export async function setDone(id: string, date: LocalDate, done: boolean) {
  const clock = clockFrom(await getSettings());
  await db.$transaction(async (tx) => {
    const event = await tx.event.findFirst({ where: { id, deletedAt: null }, include: { exceptions: true } });
    if (!event || !isOccurrence({ ...event, exceptions: event.exceptions.map((e) => e.occurrenceDate) }, date))
      throw new ApiError(404, "This event no longer exists");
    if (done) await tx.eventDone.createMany({ data: [{ eventId: id, occurrenceDate: date }], skipDuplicates: true });
    else await tx.eventDone.deleteMany({ where: { eventId: id, occurrenceDate: date } });
    await syncEventReminders(tx, id, clock);
  });
}

/** Returns what is needed to undo the delete. */
export async function deleteEvent(id: string, scope: "one" | "future", date: LocalDate): Promise<UndoDelete> {
  const clock = clockFrom(await getSettings());
  return db.$transaction(async (tx) => {
    const event = await tx.event.findFirst({ where: { id, deletedAt: null }, include: { exceptions: true } });
    if (!event) throw new ApiError(404, "This event no longer exists");
    const series = { ...event, exceptions: event.exceptions.map((e) => e.occurrenceDate) };

    let undo: UndoDelete;
    if (event.repeat !== "NONE" && scope === "one") {
      await tx.eventException.upsert({
        where: { eventId_occurrenceDate: { eventId: id, occurrenceDate: date } },
        create: { eventId: id, occurrenceDate: date },
        update: {},
      });
      undo = { type: "exception", date };
    } else if (event.repeat !== "NONE" && occurrencesBetween(series, event.startDate, addDays(date, -1)).length > 0) {
      await tx.event.update({ where: { id }, data: { repeatUntil: addDays(date, -1) } });
      undo = { type: "until", repeatUntil: event.repeatUntil };
    } else {
      await tx.event.update({ where: { id }, data: { deletedAt: new Date() } });
      undo = { type: "event" };
    }
    await syncEventReminders(tx, id, clock);
    return undo;
  });
}

export async function undoDeleteEvent(id: string, undo: UndoDelete) {
  const clock = clockFrom(await getSettings());
  await db.$transaction(async (tx) => {
    if (!(await tx.event.findUnique({ where: { id } }))) throw new ApiError(404, "It is too late to undo this");
    if (undo.type === "event") await tx.event.update({ where: { id }, data: { deletedAt: null } });
    if (undo.type === "until") await tx.event.update({ where: { id }, data: { repeatUntil: undo.repeatUntil } });
    if (undo.type === "exception")
      await tx.eventException.deleteMany({ where: { eventId: id, occurrenceDate: undo.date } });
    await syncEventReminders(tx, id, clock);
  });
}
