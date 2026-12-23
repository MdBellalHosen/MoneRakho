"use client";

import { ChevronDown, ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { fetcher, messageOf, request } from "@/lib/client/api";
import { useMediaQuery, useRefresh, useSettings, useToday } from "@/lib/client/hooks";
import { addDays, addMonths, longDate, monthGrid, monthName, parts, relativeDay, shortDate, startOfMonth, startOfWeek } from "@/lib/dates";
import type { CalendarDto, OccurrenceDto } from "@/lib/types";
import { DayList, NoteRow } from "../events/day-list";
import { EventRow } from "../events/event-row";
import { Button, IconButton } from "../ui/button";
import { EmptyState, LoadError, Segmented } from "../ui/controls";
import { useUi } from "../ui-provider";
import { MonthPicker } from "./month-picker";
import { MonthView } from "./month-view";
import { TimeGrid } from "./time-grid";

type View = "month" | "week" | "day" | "agenda";
const VIEWS: { value: View; label: string }[] = [
  { value: "month", label: "Month" }, { value: "week", label: "Week" }, { value: "day", label: "Day" }, { value: "agenda", label: "Agenda" },
];
const AGENDA_DAYS = 60;

export function CalendarPage() {
  const ui = useUi();
  const refresh = useRefresh();
  const today = useToday();
  const { data: settings } = useSettings();
  const weekStart = settings?.weekStart ?? 0;
  const wide = useMediaQuery("(min-width: 640px)");

  const [view, setView] = useState<View>("month");
  const [chosen, setChosen] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [agendaPages, setAgendaPages] = useState(1);
  const selected = chosen ?? today;

  // One month on each side is loaded too, so a swipe shows its events at once.
  const from = view === "agenda" ? today : monthGrid(addMonths(startOfMonth(selected), -1), weekStart)[0];
  const to = view === "agenda" ? addDays(today, AGENDA_DAYS * agendaPages) : monthGrid(addMonths(startOfMonth(selected), 1), weekStart)[41];
  const { data, error, mutate } = useSWR<CalendarDto>(settings && `/api/events?from=${from}&to=${to}`, fetcher, { keepPreviousData: true });
  const events = data?.events ?? [];
  const notes = data?.notes ?? [];

  const step = (direction: 1 | -1) =>
    setChosen(view === "month" ? addMonths(selected, direction) : addDays(selected, direction * (view === "week" ? 7 : 1)));

  async function move(event: OccurrenceDto, to: string) {
    const post = (id: string, date: string, target: string) =>
      request<{ id: string; date: string; split: boolean }>(`/api/events/${id}/move`, "POST", { date, to: target });
    try {
      const moved = await post(event.id, event.date, to);
      setChosen(to);
      await refresh();
      const undo = async () => {
        if (moved.split) {
          // The moved date became its own event. Remove it and give the date back to the series.
          await request(`/api/events/${moved.id}?scope=future&date=${to}`, "DELETE");
          await request(`/api/events/${event.id}/restore`, "POST", { type: "exception", date: event.date });
        } else await post(event.id, to, event.date);
        setChosen(event.date);
        await refresh();
        ui.toast("Event moved back.");
      };
      ui.toast(`Moved to ${shortDate(to)}${moved.split ? ", this one only" : ""}.${to >= today && event.date >= today ? " Its reminders moved too." : ""}`, {
        action: { label: "Undo", run: () => void undo().catch((e) => ui.toast(messageOf(e), { tone: "error" })) },
      });
    } catch (e) {
      ui.toast(messageOf(e), { tone: "error" });
    }
  }

  const week = Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(selected, weekStart), i));
  const heading =
    view === "day" ? shortDate(selected)
      : view === "agenda" ? "Agenda"
        : view === "week" && monthName(week[0]) !== monthName(week[6]) ? `${monthName(week[0]).slice(0, 3)} to ${monthName(week[6]).slice(0, 3)}`
          : monthName(selected);

  const dayEvents = events.filter((e) => e.date === selected);
  const dayNotes = notes.filter((n) => n.date === selected);
  const dayPanel = (
    <section aria-label={longDate(selected)}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-section font-semibold">
          {shortDate(selected)}<span className="ml-2 text-base font-medium text-muted">{relativeDay(selected, today)}</span>
        </h2>
        <IconButton label={`Add event on ${shortDate(selected)}`} className="-mr-2 text-primary" onClick={() => ui.newEvent({ startDate: selected })}>
          <Plus className="size-6" />
        </IconButton>
      </div>
      {dayEvents.length + dayNotes.length === 0 ? (
        <EmptyState title="Nothing on this day"><Button onClick={() => ui.newEvent({ startDate: selected })}>Add event</Button></EmptyState>
      ) : (
        <div className="py-1">
          {dayEvents.map((e) => <EventRow key={e.id} event={e} />)}
          {dayNotes.map((n) => <NoteRow key={n.id} note={n} />)}
        </div>
      )}
    </section>
  );

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-3 pt-3 sm:px-6 sm:pt-6">
      <header className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 px-2">
        <h1 className="mr-auto">
          {view === "agenda" ? <span className="text-title font-bold">{heading}</span> : (
            <button type="button" onClick={() => setPicking(true)} aria-label={`${heading} ${parts(selected).year}. Choose another month`} className="-ml-1.5 flex min-h-11 items-center gap-1.5 rounded-xl px-1.5 hover:bg-sunken">
              <span className="text-title font-bold">{heading}</span>{" "}
              <span className="tabular self-end pb-1 text-lg text-muted">{parts(selected).year}</span>
              <ChevronDown aria-hidden className="size-5 text-muted" />
            </button>
          )}
        </h1>
        <div className="-mr-1 flex items-center">
          {view !== "agenda" && (
            <>
              <IconButton label="Previous" className="max-sm:hidden" onClick={() => step(-1)}><ChevronLeft className="size-5.5" /></IconButton>
              <IconButton label="Next" className="max-sm:hidden" onClick={() => step(1)}><ChevronRight className="size-5.5" /></IconButton>
              <button type="button" onClick={() => setChosen(null)} disabled={selected === today} className="min-h-11 rounded-xl px-3 font-semibold text-primary hover:bg-sunken disabled:text-muted">
                Today
              </button>
            </>
          )}
          <IconButton label="Search" onClick={ui.openSearch}><Search className="size-5.5" /></IconButton>
        </div>
        <Segmented label="Calendar view" value={view} options={VIEWS} onChange={setView} className="w-full lg:w-80" />
      </header>

      {error && !data && <LoadError error={error} onRetry={() => void mutate()} />}

      {view === "month" && (
        <div className="grid flex-1 gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
          <MonthView selected={selected} today={today} weekStart={weekStart} events={events} notes={notes} wide={wide} onSelect={setChosen} onStep={step} onMove={(event, to) => void move(event, to)} />
          <div className="px-2 pb-6 max-lg:border-t max-lg:border-line max-lg:pt-3 lg:border-l lg:border-line lg:pl-6">{dayPanel}</div>
        </div>
      )}
      {(view === "week" || view === "day") && (
        <TimeGrid
          key={view} days={view === "week" ? week : [selected]} today={today} events={events} notes={notes}
          onDay={(date) => { setChosen(date); setView("day"); }}
          onStep={view === "day" ? step : undefined}
        />
      )}
      {view === "agenda" && (
        <div className="mx-auto w-full max-w-3xl px-2 pb-8">
          {data && events.length + notes.length === 0 ? (
            <EmptyState title="Nothing is planned" text={`No events in the next ${AGENDA_DAYS * agendaPages} days.`}>
              <Button variant="primary" onClick={() => ui.newEvent()}>Add an event</Button>
            </EmptyState>
          ) : (
            <DayList events={events} notes={notes} today={today} />
          )}
          {agendaPages < 6 && <Button className="mt-4 w-full" onClick={() => setAgendaPages((n) => n + 1)}>Show {AGENDA_DAYS} more days</Button>}
        </div>
      )}
      <MonthPicker open={picking} value={selected} today={today} onClose={() => setPicking(false)} onPick={setChosen} />
    </div>
  );
}
