"use client";

import clsx from "clsx";
import { animate, motion, useMotionValue, useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { useMediaQuery } from "@/lib/client/hooks";
import { addDays, addMonths, longDate, monthGrid, parts, startOfMonth, weekdayNames } from "@/lib/dates";
import type { CalendarDto, OccurrenceDto } from "@/lib/types";
import { colorVar, tint } from "../category";
import { useEventDrag } from "./use-event-drag";

interface Props {
  selected: string;
  today: string;
  weekStart: number;
  events: OccurrenceDto[];
  notes: CalendarDto["notes"];
  wide: boolean;
  onSelect: (date: string) => void;
  onStep: (direction: 1 | -1) => void;
  onMove: (event: OccurrenceDto, to: string) => void;
}

/** Three months side by side. The strip follows the finger, then settles on one of them. */
export function MonthView(props: Props) {
  const { selected, weekStart, onSelect, onStep, onMove, wide, events } = props;
  const frame = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const reduced = useReducedMotion();
  const month = startOfMonth(selected);
  const previous = useRef(month);
  // The months beside this one are drawn a moment later, so the first view is quick.
  const [neighbours, setNeighbours] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setNeighbours(true), 300);
    return () => clearTimeout(timer);
  }, []);
  const swiped = useRef(false);
  const dragging = useRef(false);
  // With a mouse, dragging moves an event. With a finger, it changes the month.
  const mouse = useMediaQuery("(hover: hover) and (pointer: fine)");
  const canMove = mouse && wide;
  const eventDrag = useEventDrag(events, onMove);

  // Arrows, "Today" and the picker slide too. A swipe has already moved the strip.
  useLayoutEffect(() => {
    if (previous.current === month) return;
    const direction = month > previous.current ? 1 : -1;
    previous.current = month;
    if (swiped.current || reduced) {
      swiped.current = false;
      x.set(0);
      return;
    }
    x.set(direction * (frame.current?.offsetWidth ?? 0));
    const controls = animate(x, 0, { duration: 0.25, ease: "easeOut" });
    return () => controls.stop();
  }, [month, reduced, x]);

  async function settle(offset: number, velocity: number) {
    const width = frame.current?.offsetWidth ?? 1;
    const direction = offset < -width / 4 || velocity < -450 ? 1 : offset > width / 4 || velocity > 450 ? -1 : 0;
    if (direction === 0) {
      void animate(x, 0, { duration: 0.2, ease: "easeOut" });
      return;
    }
    await animate(x, -direction * width, { duration: 0.2, ease: "easeOut" });
    swiped.current = true;
    onStep(direction as 1 | -1);
  }

  function onKeyDown(event: KeyboardEvent) {
    const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!move) return;
    event.preventDefault();
    const next = addDays(selected, move);
    onSelect(next);
    requestAnimationFrame(() => frame.current?.querySelector<HTMLElement>(`[data-current] [data-date="${next}"]`)?.focus());
  }

  return (
    <div ref={frame} className="min-w-0 touch-pan-y overflow-hidden" onKeyDown={onKeyDown} {...(canMove ? eventDrag.handlers : {})}>
      {eventDrag.ghost}
      <div className="grid grid-cols-7">
        {weekdayNames(weekStart).map((name) => (
          <div key={name} className="py-2 text-center text-sm font-medium text-muted">
            <span className="sr-only">{name}</span>
            <span aria-hidden>{name.slice(0, 3)}</span>
          </div>
        ))}
      </div>
      <motion.div
        className="relative"
        style={{ x }}
        drag={canMove ? false : "x"}
        dragDirectionLock
        dragMomentum={false}
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={1}
        onDragStart={() => { dragging.current = true; }}
        onDragEnd={(_, info) => {
          void settle(info.offset.x, info.velocity.x);
          setTimeout(() => { dragging.current = false; });
        }}
        // Lifting the finger after a swipe must not also select the date under it.
        onClickCapture={(e) => dragging.current && e.stopPropagation()}
      >
        {(neighbours ? [-1, 0, 1] : [0]).map((offset) => (
          <div
            key={addMonths(month, offset)}
            data-current={offset === 0 ? "" : undefined}
            inert={offset !== 0}
            className={clsx(offset !== 0 && "absolute inset-0")}
            style={{ transform: offset ? `translateX(${offset * 100}%)` : undefined }}
          >
            <MonthGrid {...props} month={addMonths(month, offset)} active={offset === 0} canMove={canMove} dropDate={eventDrag.over} />
          </div>
        ))}
      </motion.div>
    </div>
  );
}

function MonthGrid({ month, active, selected, today, weekStart, events, notes, wide, onSelect, canMove, dropDate }: Props & { month: string; active: boolean; canMove: boolean; dropDate: string | null }) {
  return (
    <div className="grid grid-cols-7 max-sm:gap-y-0.5 sm:border-t sm:border-line">
      {monthGrid(month, weekStart).map((date) => {
        const inMonth = date.slice(0, 7) === month.slice(0, 7);
        const list = events.filter((e) => e.date === date);
        const hasNote = notes.some((n) => n.date === date);
        const isSelected = active && date === selected;
        const isToday = date === today;
        const count = [list.length && `${list.length} ${list.length === 1 ? "event" : "events"}`, hasNote && "a note"].filter(Boolean).join(" and ");
        return (
          <button
            key={date}
            type="button"
            data-date={date}
            tabIndex={isSelected ? 0 : -1}
            aria-pressed={isSelected}
            aria-label={`${longDate(date)}${isToday ? ", today" : ""}${count ? `, ${count}` : ""}`}
            onClick={() => onSelect(date)}
            className={clsx(
              "flex min-h-13 min-w-0 flex-col items-center gap-0.5 pt-0.5 outline-offset-[-2px] sm:min-h-24 sm:items-stretch sm:border-b sm:border-line sm:p-1 lg:min-h-28",
              active && dropDate === date && "rounded-lg bg-sunken outline-2 outline-primary",
            )}
          >
            <span className="relative flex size-9 items-center justify-center sm:size-8 sm:self-start">
              {isToday && <span className={clsx("absolute rounded-full bg-marigold", isSelected ? "-inset-0.5" : "inset-0")} />}
              {isSelected && (
                <motion.span layoutId="selected-day" transition={{ duration: 0.2, ease: "easeOut" }} className="absolute inset-0 rounded-full bg-primary" />
              )}
              <span className={clsx("tabular relative text-[1.0625rem] font-medium", isSelected ? "text-on-primary" : isToday ? "text-on-marigold" : !inMonth && "text-muted", (isToday || isSelected) && "font-bold")}>
                {parts(date).day}
              </span>
            </span>
            {wide ? (
              <span className="flex min-w-0 flex-col gap-0.5">
                {list.slice(0, list.length > 3 ? 2 : 3).map((e) => (
                  <span key={e.id} data-event={canMove ? `${e.id} ${e.date}` : undefined} title={canMove ? "Drag to another date" : undefined} className="truncate rounded-md px-1.5 py-0.5 text-left text-[0.8125rem] leading-4 font-semibold data-done:line-through" data-done={e.done || undefined} style={tint(e.category?.colorKey)}>{e.title}</span>
                ))}
                {list.length > 3 && <span className="px-1.5 text-left text-[0.8125rem] leading-4 text-muted">{list.length - 2} more</span>}
                {hasNote && list.length < 3 && <span className="px-1.5 text-left text-[0.8125rem] leading-4 text-muted">Note</span>}
              </span>
            ) : (
              <span className="flex h-2 items-center gap-0.5">
                {list.slice(0, 3).map((e) => <span key={e.id} className={e.done ? "size-1.5 rounded-full opacity-40" : "size-1.5 rounded-full"} style={{ background: colorVar(e.category?.colorKey) }} />)}
                {hasNote && <span className="h-1 w-2 rounded-full bg-muted" />}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
