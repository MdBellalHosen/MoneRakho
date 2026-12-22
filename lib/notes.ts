import type { ColorKey } from "./categories";
import { db } from "./db";
import type { Prisma } from "./generated/prisma/client";
import { ApiError } from "./http";
import { nextOccurrence } from "./recurrence";
import type { NotePatch, NoteView } from "./schemas";
import type { NoteDto, NoteSummaryDto } from "./types";

export const noteInclude = { items: { orderBy: { order: "asc" } } } satisfies Prisma.NoteInclude;
type LoadedNote = Prisma.NoteGetPayload<{ include: typeof noteInclude }>;

export function toNoteSummary(n: LoadedNote): NoteSummaryDto {
  return {
    id: n.id,
    title: n.title,
    preview: n.body.replace(/\s+/g, " ").trim().slice(0, 160) || n.items.map((i) => i.text).join(", ").slice(0, 160),
    noteDate: n.noteDate,
    pinned: n.pinned,
    color: n.color as ColorKey | null,
    tags: n.tags,
    isPrivate: n.isPrivate,
    archived: n.archivedAt !== null,
    itemsDone: n.items.filter((i) => i.done).length,
    itemsTotal: n.items.length,
    updatedAt: n.updatedAt.toISOString(),
  };
}

export interface NoteFilter {
  text?: string;
  /** The chat passes false, so private notes never leave the database. */
  includePrivate?: boolean;
  /** Archived and deleted notes stay out of every other list. */
  view?: NoteView;
  take?: number;
}

const noteWhere = ({ text, includePrivate = true, view = "active" }: NoteFilter): Prisma.NoteWhereInput => {
  const contains = text ? { contains: text, mode: "insensitive" as const } : undefined;
  return {
    ...(view === "deleted" ? { deletedAt: { not: null } } : { deletedAt: null, archivedAt: view === "archive" ? { not: null } : null }),
    ...(includePrivate ? {} : { isPrivate: false }),
    ...(contains
      ? { OR: [{ title: contains }, { body: contains }, { items: { some: { text: contains } } }, { tags: { has: text!.toLowerCase() } }] }
      : {}),
  };
};

export const findNotes = (filter: NoteFilter = {}) =>
  db.note.findMany({
    where: noteWhere(filter),
    include: noteInclude,
    orderBy: filter.view === "deleted" ? { deletedAt: "desc" } : [{ pinned: "desc" }, { updatedAt: "desc" }],
    take: filter.take ?? 500,
  });

export async function getNote(id: string): Promise<NoteDto> {
  const note = await db.note.findFirst({
    where: { id, deletedAt: null },
    include: { ...noteInclude, event: { include: { exceptions: true } } },
  });
  if (!note) throw new ApiError(404, "This note no longer exists");
  const event = note.event?.deletedAt ? null : note.event;
  return {
    ...toNoteSummary(note),
    body: note.body,
    eventId: event?.id ?? null,
    event: event && {
      id: event.id,
      title: event.title,
      date:
        nextOccurrence({ ...event, exceptions: event.exceptions.map((e) => e.occurrenceDate) }, new Date().toISOString().slice(0, 10)) ??
        event.startDate,
    },
    items: note.items.map(({ text, done }) => ({ text, done })),
  };
}

export async function createNote(input: NotePatch) {
  const { items, ...data } = clean(input);
  await checkEvent(data.eventId);
  const note = await db.note.create({ data: { ...data, items: { create: ordered(items ?? []) } } });
  return { id: note.id };
}

export async function updateNote(id: string, input: NotePatch) {
  const { items, ...data } = clean(input);
  await checkEvent(data.eventId);
  await db.$transaction(async (tx) => {
    const { count } = await tx.note.updateMany({ where: { id, deletedAt: null }, data: { ...data, updatedAt: new Date() } });
    if (count === 0) throw new ApiError(404, "This note no longer exists");
    if (items) {
      await tx.checklistItem.deleteMany({ where: { noteId: id } });
      await tx.checklistItem.createMany({ data: ordered(items).map((i) => ({ ...i, noteId: id })) });
    }
  });
}

const clean = ({ archived, ...input }: NotePatch) => ({
  ...input,
  ...(archived === undefined ? {} : { archivedAt: archived ? new Date() : null }),
  ...(input.tags ? { tags: [...new Set(input.tags.map((t) => t.toLowerCase()))] } : {}),
});
const ordered = (items: { text: string; done: boolean }[]) => items.map((i, order) => ({ ...i, order }));

async function checkEvent(eventId?: string | null) {
  if (eventId && !(await db.event.findFirst({ where: { id: eventId, deletedAt: null } })))
    throw new ApiError(400, "That event was deleted. Choose another one");
}

export async function deleteNote(id: string) {
  const { count } = await db.note.updateMany({ where: { id, deletedAt: null }, data: { deletedAt: new Date() } });
  if (count === 0) throw new ApiError(404, "This note no longer exists");
}

/** Only for notes that were already deleted, so one wrong tap can never destroy a note. */
export async function deleteNoteForever(id: string) {
  const { count } = await db.note.deleteMany({ where: { id, deletedAt: { not: null } } });
  if (count === 0) throw new ApiError(404, "This note no longer exists");
}

export async function restoreNote(id: string) {
  const { count } = await db.note.updateMany({ where: { id }, data: { deletedAt: null } });
  if (count === 0) throw new ApiError(404, "It is too late to undo this");
}
