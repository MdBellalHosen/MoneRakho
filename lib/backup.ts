import { z } from "zod";
import { COLOR_KEYS, ICON_KEYS } from "./categories";
import { localNow } from "./dates";
import { db, type Tx } from "./db";
import { ApiError } from "./http";
import { createReminders, toRuleInput } from "./reminders/sync";
import { categoryInput, eventInput, localDate, notePatch } from "./schemas";
import { clockFrom, getSettings } from "./settings";
import type { RestoreDto } from "./types";

/** Everything the person wrote. Devices, chat messages and login details are left out. */
export async function exportData() {
  const [settings, categories, events, notes] = await Promise.all([
    getSettings(),
    db.category.findMany({ orderBy: { order: "asc" } }),
    db.event.findMany({
      where: { deletedAt: null },
      include: { category: true, exceptions: true, rules: true, done: true },
      orderBy: { startDate: "asc" },
    }),
    db.note.findMany({ where: { deletedAt: null }, include: { items: { orderBy: { order: "asc" } } }, orderBy: { createdAt: "asc" } }),
  ]);
  const { timezone, defaultReminderTime, defaultReminders, emailMode, weekStart, chatCanReadNotes, weeklyBackup } = settings;
  return {
    exportedAt: new Date(),
    settings: { timezone, defaultReminderTime, defaultReminders, emailMode, weekStart, chatCanReadNotes, weeklyBackup },
    categories,
    events,
    notes,
  };
}

export const copyName = (now: Date, timezone: string, format = "json") => `monerakho-${localNow(now, timezone).date}.${format}`;

// ───────────── Reading a copy ─────────────

const id = z.string().regex(/^[\w-]{1,64}$/, "The id is damaged");
const time = z.coerce.date("The saved time is damaged");

const savedCategory = categoryInput.extend({ id, colorKey: z.enum(COLOR_KEYS).catch("green"), icon: z.enum(ICON_KEYS).catch("star") });

const savedRule = z.object({
  kind: z.enum(["DAYS", "MINUTES"]),
  daysBefore: z.number().nullable(),
  timeOfDay: z.string().nullable(),
  minutesBefore: z.number().nullable(),
});

/** Events and notes go through the same rules as the forms, so a changed file cannot save anything odd. */
const savedEvent = z
  .looseObject({
    id,
    createdAt: time,
    anchorDay: z.number().int().min(1).max(31).nullish(),
    category: savedCategory.nullish(),
    exceptions: z.array(z.object({ occurrenceDate: localDate })).default([]),
    rules: z.array(savedRule).default([]),
    // Older copies do not have this.
    done: z.array(z.object({ occurrenceDate: localDate, doneAt: time })).default([]),
  })
  .transform(({ id, createdAt, anchorDay, category, exceptions, rules, done, ...event }, ctx) => {
    const input = eventInput.safeParse({ ...event, reminders: rules.map(toRuleInput) });
    if (input.success) return { id, createdAt, anchorDay, category, exceptions, done, input: input.data };
    ctx.addIssue({ code: "custom", message: input.error.issues[0].message });
    return z.NEVER;
  });

const savedNote = notePatch.extend({
  id,
  createdAt: time,
  updatedAt: time,
  archivedAt: time.nullish(),
  items: z.array(z.object({ text: z.string().max(500), done: z.boolean() })).max(200).default([]),
});

const copy = z.object({
  exportedAt: time,
  categories: z.array(savedCategory).default([]),
  events: z.array(savedEvent),
  notes: z.array(savedNote),
});
type Copy = z.output<typeof copy>;

export function readCopy(data: unknown): Copy {
  const result = copy.safeParse(data);
  if (result.success) return result.data;
  const { path, message } = result.error.issues[0];
  const [list, index] = path;
  if ((list === "events" || list === "notes") && typeof index === "number")
    throw new ApiError(400, `${list === "events" ? "Event" : "Note"} ${index + 1} in this file is damaged: ${message}. Nothing was restored`);
  throw new ApiError(400, "This is not a copy from MoneRakho. Choose the .json file you downloaded here");
}

// ───────────── Restoring ─────────────

const uniqueById = <T extends { id: string }>(list: T[]) => [...new Map(list.map((x) => [x.id, x])).values()];

/** Finds what is missing. Things that are in the app now are never touched. */
async function compare(tx: Tx, saved: Copy) {
  // One after the other, because a transaction has a single connection.
  const events = await tx.event.findMany({ select: { id: true, deletedAt: true } });
  const notes = await tx.note.findMany({ select: { id: true, deletedAt: true } });
  const categories = await tx.category.findMany();
  const split = <T extends { id: string }>(list: T[], now: { id: string; deletedAt: Date | null }[]) => {
    const state = new Map(now.map((x) => [x.id, x.deletedAt]));
    const all = uniqueById(list);
    return {
      total: all.length,
      missing: all.filter((x) => !state.has(x.id)),
      deleted: all.filter((x) => state.get(x.id)),
    };
  };

  // The same category can have another id after a fresh install, so the name counts too.
  const wanted = uniqueById([...saved.categories, ...saved.events.flatMap((e) => e.category ?? [])]);
  const same = (c: { id: string; name: string }) =>
    categories.find((x) => x.id === c.id) ?? categories.find((x) => x.name.trim().toLowerCase() === c.name.toLowerCase());
  return {
    events: split(saved.events, events),
    notes: split(saved.notes, notes),
    newCategories: wanted.filter((c) => !same(c)),
    categoryIds: new Map(wanted.map((c) => [c.id, same(c)?.id ?? c.id])),
    nextOrder: Math.max(-1, ...categories.map((c) => c.order)) + 1,
  };
}

const summary = (saved: Copy, { events, notes, newCategories }: Awaited<ReturnType<typeof compare>>): RestoreDto => {
  const count = (x: { total: number; missing: unknown[]; deleted: unknown[] }) => {
    const add = x.missing.length + x.deleted.length;
    return { add, same: x.total - add };
  };
  return { exportedAt: saved.exportedAt.toISOString(), events: count(events), notes: count(notes), categories: newCategories.length };
};

export const previewRestore = async (saved: Copy) => summary(saved, await db.$transaction((tx) => compare(tx, saved)));

/** Adds everything that is missing, or nothing at all if one step fails. */
export async function restoreCopy(saved: Copy, now = new Date()): Promise<RestoreDto> {
  const clock = clockFrom(await getSettings());
  return db.$transaction(
    async (tx) => {
      // A second restore waits here, then finds nothing left to add.
      await tx.$queryRaw`SELECT "id" FROM "Settings" WHERE "id" = 1 FOR UPDATE`;
      const found = await compare(tx, saved);
      const { events, notes, newCategories, categoryIds, nextOrder } = found;

      await tx.category.createMany({
        data: newCategories.map(({ id, name, colorKey, icon }, i) => ({ id, name, colorKey, icon, order: nextOrder + i })),
      });

      const eventRow = ({ id, createdAt, category, anchorDay, input: { reminders: _, categoryId: __, ...event } }: Copy["events"][number]) => ({
        ...event,
        id,
        createdAt,
        categoryId: category ? categoryIds.get(category.id)! : null,
        anchorDay: event.repeat === "MONTHLY" || event.repeat === "YEARLY" ? (anchorDay ?? Number(event.startDate.slice(8))) : null,
      });
      const oldEvents = { eventId: { in: events.deleted.map((e) => e.id) } };
      await tx.reminderRule.deleteMany({ where: oldEvents });
      await tx.eventException.deleteMany({ where: oldEvents });
      await tx.eventDone.deleteMany({ where: oldEvents });
      for (const e of events.deleted) await tx.event.update({ where: { id: e.id }, data: { ...eventRow(e), deletedAt: null } });
      await tx.event.createMany({ data: events.missing.map(eventRow) });

      const added = [...events.missing, ...events.deleted];
      await tx.eventException.createMany({
        data: added.flatMap((e) => e.exceptions.map((x) => ({ eventId: e.id, occurrenceDate: x.occurrenceDate }))),
        skipDuplicates: true,
      });
      await tx.eventDone.createMany({
        data: added.flatMap((e) => e.done.map(({ occurrenceDate, doneAt }) => ({ eventId: e.id, occurrenceDate, doneAt }))),
        skipDuplicates: true,
      });
      await tx.reminderRule.createMany({
        data: added.flatMap((e) =>
          e.input.reminders.map((r) =>
            r.kind === "DAYS"
              ? { eventId: e.id, kind: r.kind, daysBefore: r.daysBefore, timeOfDay: r.timeOfDay ?? null }
              : { eventId: e.id, kind: r.kind, minutesBefore: r.minutesBefore },
          ),
        ),
      });
      // Only future reminders are made, so an old copy never sends a pile of notifications.
      await createReminders(tx, { id: { in: added.map((e) => e.id) } }, clock, now);

      const linkable = new Set((await tx.event.findMany({ where: { deletedAt: null }, select: { id: true } })).map((e) => e.id));
      const noteRow = ({ items: _, archived: __, eventId, ...note }: Copy["notes"][number]) => ({
        ...note,
        archivedAt: note.archivedAt ?? null,
        eventId: eventId && linkable.has(eventId) ? eventId : null,
      });
      await tx.checklistItem.deleteMany({ where: { noteId: { in: notes.deleted.map((n) => n.id) } } });
      for (const n of notes.deleted) await tx.note.update({ where: { id: n.id }, data: { ...noteRow(n), deletedAt: null } });
      await tx.note.createMany({ data: notes.missing.map(noteRow) });
      await tx.checklistItem.createMany({
        data: [...notes.missing, ...notes.deleted].flatMap((n) => n.items.map((item, order) => ({ ...item, order, noteId: n.id }))),
      });
      return summary(saved, found);
    },
    { maxWait: 10_000, timeout: 45_000 },
  );
}
