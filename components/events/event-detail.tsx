"use client";

import { AlarmClock, Check, CircleCheck, Copy, MapPin, Pencil, Repeat, Trash2 } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { fetcher, messageOf, request } from "@/lib/client/api";
import { FOLLOW_UP_DAYS } from "@/lib/config";
import { useNow, useOnline, useRefresh, useSettings } from "@/lib/client/hooks";
import { addDays, displayTime, localNow, isLocalDate, listWeekdays, longDate, relativeDay, shortDate, toInstant } from "@/lib/dates";
import { describeInstant, lastCall, usefulUntil } from "@/lib/reminders/rules";
import type { DeleteResult, EventDetailDto } from "@/lib/types";
import { CategoryIcon, colorVar } from "../category";
import { Thread } from "../thread";
import { Button } from "../ui/button";
import { Field, Input, LoadError, Select } from "../ui/controls";
import { Menu } from "../ui/menu";
import { useUi } from "../ui-provider";
import { NoteRow } from "./day-list";
import { timeLabel } from "./event-row";
import { QUARTER_HOURS } from "./rules-editor";
import { useDone } from "./use-done";

const REPEAT_TEXT = { NONE: "", DAILY: "Every day", WEEKLY: "Every week", MONTHLY: "Every month", YEARLY: "Every year" };

/** Shown in a sheet inside the app, and as a page when a notification is tapped. */
export function EventDetail({ id, date, onGone }: { id: string; date?: string; onGone: () => void }) {
  const ui = useUi();
  const online = useOnline();
  const refresh = useRefresh();
  const now = useNow();
  const { data: settings } = useSettings();
  const { data: event, error, mutate } = useSWR<EventDetailDto>(`/api/events/${id}${date ? `?date=${date}` : ""}`, fetcher);
  const setDone = useDone();
  const [confirming, setConfirming] = useState(false);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);

  if (error && !event) return <LoadError error={error} onRetry={() => void mutate()} />;
  if (!event || !settings)
    return (
      <div className="space-y-3 pb-4" aria-label="Loading">
        <div className="skeleton h-9 w-2/3" />
        <div className="skeleton h-5 w-1/2" />
        <div className="skeleton mt-6 h-16 w-full" />
      </div>
    );

  const tz = settings.timezone;
  const today = localNow(now, tz).date;
  const until = lastCall(event, event.date, tz);
  const upcoming = usefulUntil(event, event.date, tz) > now;
  const canSnooze = until > now && !event.done;
  // Finishing it is the main action once the day is here, or when the person asked to be chased.
  const doneFirst = event.untilDone || event.date <= today;
  const last = addDays(event.date, FOLLOW_UP_DAYS);

  async function mark(done: boolean) {
    setBusy(true);
    await setDone(event!, done);
    await mutate();
    setBusy(false);
  }
  const snoozes = [
    { label: "In 1 hour", option: "hour", at: new Date(now.getTime() + 3_600_000) },
    { label: "This evening", option: "evening", at: toInstant(today, "18:00", tz) },
    { label: "Tomorrow morning", option: "tomorrow", at: toInstant(addDays(today, 1), settings.defaultReminderTime, tz) },
  ];

  async function remove(scope: "one" | "future") {
    if (!event) return;
    setBusy(true);
    try {
      const { undo } = await request<DeleteResult>(`/api/events/${event.id}?scope=${scope}&date=${event.date}`, "DELETE");
      onGone();
      await refresh();
      ui.toast("Event deleted.", {
        action: {
          label: "Undo",
          run: () =>
            void request(`/api/events/${event.id}/restore`, "POST", undo)
              .then(refresh)
              .then(() => ui.toast("Event restored."))
              .catch((e) => ui.toast(messageOf(e), { tone: "error" })),
        },
      });
    } catch (e) {
      ui.toast(messageOf(e), { tone: "error" });
      setBusy(false);
    }
  }

  async function snooze(option: string, at?: { day: string; time: string }) {
    try {
      const reply = await request<{ at: string }>("/api/reminders/snooze", "POST", { eventId: id, date: event!.date, option, ...at });
      setPicking(false);
      await Promise.all([mutate(), refresh()]);
      ui.toast(`You'll be reminded again ${describeInstant(new Date(reply.at), tz)}.`);
    } catch (e) {
      ui.toast(messageOf(e), { tone: "error" });
    }
  }

  return (
    <article>
      <h1 className="text-title font-bold wrap-anywhere">{event.title}</h1>
      <p className="mt-1.5 text-base">
        {longDate(event.date)}, <span className="font-semibold">{relativeDay(event.date, today)}</span>
      </p>
      <p className="tabular text-base text-muted">{timeLabel(event)}</p>

      <div className="mt-6">
        <Thread date={event.date} startTime={event.startTime} reminders={event.reminders} timezone={tz} now={now} />
        {event.reminders.length === 0 && upcoming && !event.done && <p className="mt-3 text-base text-muted">No reminder is set for this event.</p>}
        {event.untilDone && !event.done && last >= today && (
          <p className="mt-3 text-base text-muted">
            {upcoming ? "If it is not done by then" : "Until it is done"}, you&apos;ll be reminded every day{event.repeat === "NONE" ? ` until ${shortDate(last)}` : ", for up to 7 days or until the next date"}.
          </p>
        )}
        {event.doneAt && (
          <p className="mt-4 flex items-center gap-2.5 rounded-xl bg-sunken px-3.5 py-3 text-base font-semibold">
            <CircleCheck aria-hidden className="size-5.5 shrink-0 text-primary" /> <span className="tabular">Done {describeInstant(new Date(event.doneAt), tz)}</span>
          </p>
        )}
      </div>

      <dl className="mt-6 space-y-2.5 text-base">
        {event.location && <Row icon={<MapPin className="size-5" />} label="Place">{event.location}</Row>}
        {event.repeat !== "NONE" && (
          <Row icon={<Repeat className="size-5" />} label="Repeat">
            {event.repeatDays.length ? `Every ${listWeekdays(event.repeatDays)}` : REPEAT_TEXT[event.repeat]}{event.repeatUntil && `, until ${shortDate(event.repeatUntil)}`}
          </Row>
        )}
        {event.category && (
          <Row icon={<CategoryIcon category={event.category} />} label="Category">
            <span style={{ color: colorVar(event.category.colorKey) }}>{event.category.name}</span>
          </Row>
        )}
      </dl>
      {event.description && <p className="mt-4 max-w-prose text-base wrap-anywhere whitespace-pre-wrap">{event.description}</p>}

      {event.notes.length > 0 && (
        <section className="mt-6">
          <h2 className="text-sm font-medium text-muted">Linked notes</h2>
          {event.notes.map((n) => <NoteRow key={n.id} note={n} />)}
        </section>
      )}

      {picking && canSnooze && (
        <SnoozePicker timezone={tz} now={now} until={until} onSet={(at) => void snooze("custom", at)} onCancel={() => setPicking(false)} />
      )}

      {confirming ? (
        <div role="alertdialog" aria-label="Delete this event?" className="mt-7 rounded-2xl bg-bg p-4">
          <p className="text-base font-semibold">{event.repeat === "NONE" ? "Delete this event?" : "This event repeats. What do you want to delete?"}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {event.repeat !== "NONE" && <Button variant="danger" disabled={busy} onClick={() => void remove("one")}>This one only</Button>}
            <Button variant="danger" disabled={busy} onClick={() => void remove("future")}>
              {event.repeat === "NONE" ? "Delete event" : event.isFirst ? "All of them" : "This and all future"}
            </Button>
            <Button variant="plain" onClick={() => setConfirming(false)}>Keep it</Button>
          </div>
        </div>
      ) : (
        <div className="mt-7 flex flex-wrap gap-2">
          {event.done
            ? <Button disabled={!online || busy} onClick={() => void mark(false)}>Not done yet</Button>
            : <Button variant={doneFirst ? "primary" : "soft"} disabled={!online || busy} onClick={() => void mark(true)}><Check className="size-5" /> Mark as done</Button>}
          <Button variant={doneFirst || event.done ? "soft" : "primary"} disabled={!online} onClick={() => ui.editEvent(event)}><Pencil className="size-4.5" /> Edit</Button>
          {canSnooze && (
            <Menu
              trigger={<Button disabled={!online}><AlarmClock className="size-4.5" /> Remind me again</Button>}
              items={[
                ...snoozes.map((s) => ({
                  label: s.label,
                  hint: s.at <= now ? "Already passed" : s.at >= until ? "After the event starts" : displayTime(localNow(s.at, tz).time),
                  disabled: s.at <= now || s.at >= until,
                  onSelect: () => void snooze(s.option),
                })),
                { label: "Choose date and time", onSelect: () => setPicking(true) },
              ]}
            />
          )}
          <Button
            disabled={!online}
            onClick={() => ui.newEvent({
              title: event.title, description: event.description, location: event.location, categoryId: event.category?.id ?? null,
              allDay: event.allDay, startTime: event.startTime, endTime: event.endTime, startDate: event.date < today ? today : event.date, reminders: event.rules, untilDone: event.untilDone,
            })}
          >
            <Copy className="size-4.5" /> Duplicate
          </Button>
          <Button variant="danger" disabled={!online} onClick={() => setConfirming(true)}><Trash2 className="size-4.5" /> Delete</Button>
        </div>
      )}
    </article>
  );
}

function SnoozePicker({ timezone, now, until, onSet, onCancel }: {
  timezone: string; now: Date; until: Date; onSet: (at: { day: string; time: string }) => void; onCancel: () => void;
}) {
  const today = localNow(now, timezone).date;
  const [day, setDay] = useState(today);
  const [time, setTime] = useState("");
  const fits = (t: string) => {
    const at = isLocalDate(day) ? toInstant(day, t, timezone) : null;
    return at !== null && at > now && at < until;
  };
  const times = QUARTER_HOURS.filter(fits);
  const chosen = times.includes(time) ? time : (times[0] ?? "");
  return (
    <div role="group" aria-label="Remind me at" className="mt-7 rounded-2xl bg-bg p-4">
      <div className="flex flex-col gap-3 min-[360px]:flex-row">
        <Field label="Remind me on" className="min-w-0 flex-1">
          {(p) => <Input {...p} type="date" min={today} max={localNow(new Date(until.getTime() - 60_000), timezone).date} value={day} onChange={(e) => setDay(e.target.value)} className="tabular" />}
        </Field>
        <Field label="At" className="min-w-0 flex-1">
          {(p) => (
            <Select {...p} value={chosen} disabled={!times.length} onChange={(e) => setTime(e.target.value)} className="tabular">
              {times.map((t) => <option key={t} value={t}>{displayTime(t)}</option>)}
            </Select>
          )}
        </Field>
      </div>
      {!times.length && <p className="mt-2 text-sm text-muted">No time is left on that day. Choose a day before the event starts.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="primary" disabled={!chosen} onClick={() => onSet({ day, time: chosen })}>Set reminder</Button>
        <Button variant="plain" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

function Row({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <dt className="mt-0.5 shrink-0 text-muted">{icon}<span className="sr-only">{label}</span></dt>
      <dd className="min-w-0 wrap-anywhere">{children}</dd>
    </div>
  );
}
