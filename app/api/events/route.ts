import { diffDays, localNow } from "@/lib/dates";
import { db } from "@/lib/db";
import { createEvent, listOccurrences, searchEvents } from "@/lib/events";
import { ApiError } from "@/lib/http";
import { eventInput, localDate } from "@/lib/schemas";
import { withAuth } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import type { CalendarDto } from "@/lib/types";

/** ?from=…&to=… for the calendar, or ?q=… to search */
export const GET = withAuth(async (request) => {
  const query = new URL(request.url).searchParams;
  const text = query.get("q")?.trim();
  if (text) return searchEvents(text, localNow(new Date(), (await getSettings()).timezone).date);

  const from = localDate.parse(query.get("from") ?? "");
  const to = localDate.parse(query.get("to") ?? "");
  if (diffDays(from, to) > 400 || from > to) throw new ApiError(400, "Choose a shorter range");

  const [events, notes] = await Promise.all([
    listOccurrences(from, to),
    db.note.findMany({
      where: { deletedAt: null, archivedAt: null, noteDate: { gte: from, lte: to } },
      select: { id: true, title: true, noteDate: true },
      orderBy: { updatedAt: "desc" },
    }),
  ]);
  return {
    events,
    notes: notes.map((n) => ({ id: n.id, title: n.title || "Untitled note", date: n.noteDate! })),
  } satisfies CalendarDto;
});

export const POST = withAuth(async (request) => createEvent(eventInput.parse(await request.json())));
