"use client";

import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import type { OccurrenceDto } from "@/lib/types";
import { tint } from "../category";

interface Drag {
  event: OccurrenceDto;
  x: number;
  y: number;
}

const THRESHOLD = 6;
const dateAt = (x: number, y: number) => document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-current] [data-date]")?.dataset.date ?? null;

/** Dragging an event from one date to another with the mouse. Escape cancels it. */
export function useEventDrag(events: OccurrenceDto[], onMove: (event: OccurrenceDto, to: string) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const justDragged = useRef(false);

  useEffect(() => () => stop.current?.(), []);

  function onPointerDown(down: PointerEvent) {
    justDragged.current = false;
    const [id, date] = (down.target as HTMLElement).closest<HTMLElement>("[data-event]")?.dataset.event?.split(" ") ?? [];
    const event = events.find((e) => e.id === id && e.date === date);
    if (!event || down.button !== 0) return;
    let moving = false;

    const move = (e: globalThis.PointerEvent) => {
      if (!moving && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < THRESHOLD) return;
      moving = true;
      setDrag({ event, x: e.clientX, y: e.clientY });
      setOver(dateAt(e.clientX, e.clientY));
    };
    const finish = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", finish);
      window.removeEventListener("keydown", key);
      stop.current = null;
      setDrag(null);
      setOver(null);
    };
    const up = (e: globalThis.PointerEvent) => {
      finish();
      if (!moving) return;
      justDragged.current = true;
      const to = dateAt(e.clientX, e.clientY);
      if (to && to !== event.date) onMove(event, to);
    };
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      justDragged.current = moving;
      finish();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", finish);
    window.addEventListener("keydown", key);
    stop.current = finish;
  }

  return {
    over,
    handlers: {
      onPointerDown,
      // Letting go must not also select the date under the mouse.
      onClickCapture: (e: MouseEvent) => {
        if (justDragged.current) e.stopPropagation();
        justDragged.current = false;
      },
    },
    ghost:
      drag &&
      createPortal(
        <span
          aria-hidden
          className="pointer-events-none fixed top-0 left-0 z-[80] max-w-48 cursor-grabbing truncate rounded-md px-2 py-1 text-sm font-semibold shadow-lg"
          style={{ ...tint(drag.event.category?.colorKey), transform: `translate(${drag.x + 10}px, ${drag.y + 6}px)` }}
        >
          {drag.event.title}
        </span>,
        document.body,
      ),
  };
}
