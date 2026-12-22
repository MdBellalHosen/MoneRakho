"use client";

import clsx from "clsx";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { daysInMonth, makeDate, monthName, parts } from "@/lib/dates";
import { IconButton } from "../ui/button";
import { Sheet } from "../ui/sheet";

export function MonthPicker({ open, value, today, onClose, onPick }: {
  open: boolean; value: string; today: string; onClose: () => void; onPick: (date: string) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Go to month">
      <Months value={value} today={today} onPick={(date) => { onPick(date); onClose(); }} />
    </Sheet>
  );
}

function Months({ value, today, onPick }: { value: string; today: string; onPick: (date: string) => void }) {
  const current = parts(value);
  const [year, setYear] = useState(current.year);
  return (
    <>
      <div className="mb-3 flex items-center justify-between">
        <IconButton label="Previous year" onClick={() => setYear(year - 1)}><ChevronLeft className="size-6" /></IconButton>
        <p aria-live="polite" className="tabular text-section font-semibold">{year}</p>
        <IconButton label="Next year" onClick={() => setYear(year + 1)}><ChevronRight className="size-6" /></IconButton>
      </div>
      <div className="grid grid-cols-3 gap-2 pb-2">
        {Array.from({ length: 12 }, (_, i) => {
          const month = i + 1;
          const isValue = year === current.year && month === current.month;
          const isNow = today.startsWith(makeDate(year, month, 1).slice(0, 7));
          return (
            <button
              key={month}
              type="button"
              aria-pressed={isValue}
              onClick={() => onPick(isNow ? today : makeDate(year, month, Math.min(current.day, daysInMonth(year, month))))}
              className={clsx("min-h-13 rounded-xl text-base font-semibold", isValue ? "bg-primary text-on-primary" : isNow ? "bg-marigold text-on-marigold" : "bg-sunken hover:bg-line")}
            >
              {monthName(makeDate(year, month, 1)).slice(0, 3)}
            </button>
          );
        })}
      </div>
    </>
  );
}
