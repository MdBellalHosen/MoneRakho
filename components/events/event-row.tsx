"use client";

import clsx from "clsx";
import { CircleCheck, Repeat } from "lucide-react";
import { displayTime } from "@/lib/dates";
import type { OccurrenceDto } from "@/lib/types";
import { CategoryIcon } from "../category";
import { useUi } from "../ui-provider";

export const timeLabel = (e: Pick<OccurrenceDto, "startTime" | "endTime">) =>
  e.startTime ? `${displayTime(e.startTime)}${e.endTime ? ` to ${displayTime(e.endTime)}` : ""}` : "All day";

export function EventRow({ event, note }: { event: OccurrenceDto; note?: string }) {
  const { openEvent } = useUi();
  return (
    <button
      type="button"
      onClick={() => openEvent(event.id, event.date)}
      className="-mx-2.5 flex min-h-14 w-[calc(100%+1.25rem)] items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-sunken active:bg-sunken"
    >
      {event.done ? <CircleCheck aria-label="Done" className="size-5 shrink-0 text-primary" /> : <CategoryIcon category={event.category} className="size-5 shrink-0" />}
      <span className="min-w-0 flex-1">
        <span className={clsx("block truncate text-base leading-snug font-semibold", event.done && "text-muted line-through")}>{event.title}</span>
        <span className="tabular block truncate text-sm text-muted first-letter:uppercase">
          {[note, timeLabel(event), event.location].filter(Boolean).join(", ")}
        </span>
      </span>
      {event.repeat !== "NONE" && <Repeat aria-label="Repeats" className="size-4 shrink-0 text-muted" />}
    </button>
  );
}
