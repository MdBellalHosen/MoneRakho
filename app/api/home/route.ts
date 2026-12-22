import { addDays, localNow } from "@/lib/dates";
import { getEvent, listOccurrences, nextEvents } from "@/lib/events";
import { getHealth } from "@/lib/health";
import { findNotes, toNoteSummary } from "@/lib/notes";
import { withAuth } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import type { HomeDto } from "@/lib/types";

export const GET = withAuth(async () => {
  const today = localNow(new Date(), (await getSettings()).timezone).date;
  const [[next], week, notes, health] = await Promise.all([
    nextEvents(1),
    listOccurrences(today, addDays(today, 7)),
    findNotes({ take: 50 }),
    getHealth(),
  ]);
  return {
    today,
    next: next ? await getEvent(next.id, next.date) : null,
    week,
    pinned: notes.filter((n) => n.pinned).map(toNoteSummary),
    health,
  } satisfies HomeDto;
});
