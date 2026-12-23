"use client";

import clsx from "clsx";
import { StickyNote } from "lucide-react";
import Link from "next/link";
import { motion } from "motion/react";
import { useEffect, useRef } from "react";
import { useNow, useSettings } from "@/lib/client/hooks";
import { displayTime, localNow, longDate, parts, weekdayName } from "@/lib/dates";
import type { CalendarDto, OccurrenceDto } from "@/lib/types";
import { tint } from "../category";
import { useUi } from "../ui-provider";

const HOUR = 52;
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

interface Placed {
  event: OccurrenceDto;
  start: number;
  end: number;
  column: number;
  columns: number;
}

/** Puts events that overlap next to each other. */
export function placeEvents(events: OccurrenceDto[]): Placed[] {
  const items = events
    .filter((e) => e.startTime)
    .map((event) => {
      const start = minutes(event.startTime!);
      return { event, start, end: Math.max(event.endTime ? minutes(event.endTime) : start + 60, start + 30), column: 0, columns: 1 };
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);

  let group: Placed[] = [];
  let groupEnd = -1;
  const close = () => {
    const columns = Math.max(0, ...group.map((p) => p.column)) + 1;
    for (const p of group) p.columns = columns;
    group = [];
  };
  for (const item of items) {
    if (item.start >= groupEnd) close();
    const busy = new Set(group.filter((p) => p.end > item.start).map((p) => p.column));
    while (busy.has(item.column)) item.column += 1;
    group.push(item);
    groupEnd = Math.max(group.length === 1 ? -1 : groupEnd, item.end);
  }
  close();
  return items;
}

export function TimeGrid({ days, today, events, notes, onDay, onStep }: {
  days: string[]; today: string; events: OccurrenceDto[]; notes: CalendarDto["notes"];
  onDay: (date: string) => void; onStep?: (direction: 1 | -1) => void;
}) {
  const ui = useUi();
  const { data: settings } = useSettings();
  const now = localNow(useNow(), settings?.timezone ?? "Asia/Dhaka");
  const scroller = useRef<HTMLDivElement>(null);
  const single = days.length === 1;

  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    box.scrollTop = 7.5 * HOUR;
    box.querySelector("[data-today]")?.scrollIntoView({ inline: "center", block: "nearest" });
  }, []);

  // Header and hours are two grids. The same fixed minimum width keeps their columns in line.
  const template = {
    gridTemplateColumns: `3.25rem repeat(${days.length}, minmax(0, 1fr))`,
    minWidth: single ? undefined : `${3.25 + days.length * 5.5}rem`,
  };

  return (
    <motion.div
      ref={scroller}
      className="relative mb-4 h-[calc(100dvh-17rem)] min-h-96 overflow-auto rounded-2xl bg-surface sm:h-[calc(100dvh-11rem)] lg:h-[calc(100dvh-9rem)]"
      onPanEnd={(_, info) => {
        if (onStep && Math.abs(info.offset.x) > 70 && Math.abs(info.offset.x) > Math.abs(info.offset.y) * 2) onStep(info.offset.x < 0 ? 1 : -1);
      }}
    >
      <div className="sticky top-0 z-20 grid border-b border-line bg-surface" style={template}>
        <span className="sticky left-0 z-10 bg-surface" />
        {days.map((date) => {
          const allDay = events.filter((e) => e.date === date && !e.startTime);
          return (
            <div key={date} data-today={date === today ? "" : undefined} className="min-w-0 border-l border-line px-1 pt-1.5 pb-1.5">
              <button type="button" onClick={() => onDay(date)} aria-label={`Open ${longDate(date)}`} className={clsx("mx-auto flex min-h-11 items-center gap-1.5 rounded-xl px-1.5", !single && "hover:bg-sunken")}>
                <span className="text-sm font-medium text-muted">{single ? weekdayName(date) : weekdayName(date).slice(0, 3)}</span>
                <span className={clsx("tabular flex size-8 items-center justify-center rounded-full font-semibold", date === today && "bg-marigold text-on-marigold")}>{parts(date).day}</span>
              </button>
              {allDay.map((e) => (
                <button key={e.id} type="button" onClick={() => ui.openEvent(e.id, e.date)} className="mt-0.5 block min-h-7 w-full truncate rounded-md px-1.5 text-left text-sm font-semibold data-done:line-through" data-done={e.done || undefined} style={tint(e.category?.colorKey)}>{e.title}</button>
              ))}
              {notes.filter((n) => n.date === date).map((n) => (
                <Link key={n.id} href={`/notes/${n.id}`} className="mt-0.5 flex min-h-7 items-center gap-1 truncate rounded-md px-1.5 text-sm text-muted hover:bg-sunken">
                  <StickyNote className="size-3.5 shrink-0" /><span className="truncate">{n.title}</span>
                </Link>
              ))}
            </div>
          );
        })}
      </div>

      <div className="relative grid" style={{ ...template, height: 24 * HOUR }}>
        <div className="sticky left-0 z-10 bg-surface">
          {Array.from({ length: 23 }, (_, i) => (
            <span key={i} className="tabular absolute right-2 -translate-y-1/2 text-xs text-muted" style={{ top: (i + 1) * HOUR }}>{displayTime(`${String(i + 1).padStart(2, "0")}:00`).replace(":00", "")}</span>
          ))}
        </div>
        {days.map((date) => (
          <div
            key={date}
            className="relative border-l border-line"
            style={{ backgroundImage: `linear-gradient(to bottom, var(--line) 1px, transparent 1px)`, backgroundSize: `100% ${HOUR}px` }}
            onClick={(e) => {
              if (e.target !== e.currentTarget) return;
              const hour = Math.min(23, Math.floor((e.clientY - e.currentTarget.getBoundingClientRect().top) / HOUR));
              ui.newEvent({ startDate: date, allDay: false, startTime: `${String(hour).padStart(2, "0")}:00` });
            }}
          >
            {placeEvents(events.filter((e) => e.date === date)).map(({ event, start, end, column, columns }) => (
              <button
                key={event.id}
                type="button"
                onClick={() => ui.openEvent(event.id, event.date)}
                className="absolute flex flex-col overflow-hidden rounded-lg border-2 border-surface px-1.5 py-1 text-left"
                style={{ ...tint(event.category?.colorKey), top: (start / 60) * HOUR, height: ((Math.min(end, 1440) - start) / 60) * HOUR, left: `${(column / columns) * 100}%`, width: `${100 / columns}%` }}
              >
                <span data-done={event.done || undefined} className="block shrink-0 truncate text-sm leading-tight font-semibold data-done:line-through">{event.title}</span>
                {end - start >= 45 && <span className="tabular block shrink-0 truncate text-xs">{displayTime(event.startTime!)}</span>}
              </button>
            ))}
            {date === now.date && (
              <span aria-hidden className="pointer-events-none absolute inset-x-0 z-[5] h-0.5 bg-marigold" style={{ top: (minutes(now.time) / 60) * HOUR }}>
                <span className="absolute -top-1 -left-1 size-2.5 rounded-full bg-marigold" />
              </span>
            )}
          </div>
        ))}
      </div>
    </motion.div>
  );
}
