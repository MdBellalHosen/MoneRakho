"use client";

import clsx from "clsx";
import { StickyNote } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { parts, relativeDay, weekdayName, longDate } from "@/lib/dates";
import type { CalendarDto, OccurrenceDto } from "@/lib/types";
import { EventRow } from "./event-row";

/** Events grouped by date, with the date in its own column on the left. */
export function DayList({ events, notes = [], today }: { events: OccurrenceDto[]; notes?: CalendarDto["notes"]; today: string }) {
  const dates = [...new Set([...events.map((e) => e.date), ...notes.map((n) => n.date)])].sort();
  return (
    <ol className="divide-y divide-line">
      {dates.map((date, i) => (
        <motion.li
          key={date}
          className="flex gap-4 py-2"
          initial={i < 8 ? { opacity: 0, y: 6 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, delay: i < 8 ? i * 0.03 : 0 }}
        >
          <DateColumn date={date} today={today} />
          <div className="min-w-0 flex-1">
            {events.filter((e) => e.date === date).map((e) => <EventRow key={e.id} event={e} />)}
            {notes.filter((n) => n.date === date).map((n) => <NoteRow key={n.id} note={n} />)}
          </div>
        </motion.li>
      ))}
    </ol>
  );
}

function DateColumn({ date, today }: { date: string; today: string }) {
  const relative = relativeDay(date, today);
  return (
    <div className="w-12 shrink-0 pt-2.5 text-center">
      <span className="sr-only">{`${longDate(date)}, ${relative}`}</span>
      <span aria-hidden className="block text-sm leading-none font-medium text-muted">{weekdayName(date).slice(0, 3)}</span>
      <span
        aria-hidden
        className={clsx(
          "tabular mx-auto mt-1 flex size-9 items-center justify-center rounded-full text-section font-semibold",
          date === today && "bg-marigold text-on-marigold",
        )}
      >
        {parts(date).day}
      </span>
    </div>
  );
}

export function NoteRow({ note }: { note: { id: string; title: string } }) {
  return (
    <Link href={`/notes/${note.id}`} className="-mx-2.5 flex min-h-12 items-center gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-sunken">
      <StickyNote aria-hidden className="size-5 shrink-0 text-muted" />
      <span className="min-w-0 flex-1 truncate text-base">{note.title || "Untitled note"}</span>
    </Link>
  );
}
