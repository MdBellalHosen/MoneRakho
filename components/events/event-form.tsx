"use client";

import clsx from "clsx";
import { CalendarCheck } from "lucide-react";
import { useState } from "react";
import { FOLLOW_UP_DAYS } from "@/lib/config";
import { addDays, displayTime, isLocalDate, localNow, shortDate, toInstant, weekday, weekdayNames } from "@/lib/dates";
import { request, RequestError } from "@/lib/client/api";
import { useNow, useOnline, useRefresh, useSettings } from "@/lib/client/hooks";
import { readQuickDate } from "@/lib/quick-date";
import { describeInstants, describeRule, planReminders } from "@/lib/reminders/rules";
import { eventInput, type EventFormInput, type ReminderRuleInput } from "@/lib/schemas";
import type { RepeatKind } from "@/lib/recurrence";
import type { EventDetailDto, SettingsDto } from "@/lib/types";
import { Knot } from "../thread";
import { Button } from "../ui/button";
import { Field, Input, Segmented, Select, SwitchRow, Textarea } from "../ui/controls";
import { Sheet } from "../ui/sheet";
import { useUi } from "../ui-provider";
import { QUARTER_HOURS, RulesEditor } from "./rules-editor";

export interface FormStart {
  key: number;
  event?: EventDetailDto;
  prefill?: Partial<EventFormInput> & { noteId?: string };
}

const FORM_ID = "event-form";
const REPEATS: { value: RepeatKind; label: string }[] = [
  { value: "NONE", label: "Never" }, { value: "DAILY", label: "Every day" }, { value: "WEEKLY", label: "Every week" },
  { value: "MONTHLY", label: "Every month" }, { value: "YEARLY", label: "Every year" },
];

export function EventForm({ start, onClose }: { start: FormStart | null; onClose: () => void }) {
  const { data: settings } = useSettings();
  // Keep the last content while the sheet closes, so it does not go blank.
  const [shown, setShown] = useState(start);
  if (start && start !== shown) setShown(start);
  if (!shown || !settings) return null;
  return <Form key={shown.key} open={start !== null} start={shown} settings={settings} onClose={onClose} />;
}

function initialValues({ event, prefill }: FormStart, settings: SettingsDto): EventFormInput {
  if (event)
    return {
      title: event.title, description: event.description, location: event.location, categoryId: event.category?.id ?? null,
      allDay: event.allDay, startDate: event.date, startTime: event.startTime, endTime: event.endTime,
      repeat: event.repeat, repeatUntil: event.repeatUntil, repeatDays: event.repeatDays, reminders: event.rules, untilDone: event.untilDone,
    };
  const { noteId: _, ...fields } = prefill ?? {};
  return {
    title: "", description: "", location: "", categoryId: settings.categories[0]?.id ?? null, allDay: true,
    startDate: localNow(new Date(), settings.timezone).date, startTime: null, endTime: null,
    repeat: "NONE", repeatUntil: null, repeatDays: [], reminders: settings.defaultReminders, untilDone: false, ...fields,
  };
}

function Form({ open, start, settings, onClose }: { open: boolean; start: FormStart; settings: SettingsDto; onClose: () => void }) {
  const { event, prefill } = start;
  const ui = useUi();
  const online = useOnline();
  const refresh = useRefresh();
  const now = useNow();
  const [values, setValues] = useState(() => initialValues(start, settings));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [more, setMore] = useState(Boolean(values.description || values.location || values.repeat !== "NONE"));

  const set = (patch: Partial<EventFormInput>) => {
    setValues((v) => ({ ...v, ...patch }));
    setErrors({});
    setAsking(false);
  };

  /** The first date's weekday follows the date when it changes. */
  const changeDate = (startDate: string, patch: Partial<EventFormInput> = {}) => {
    const days = values.repeatDays ?? [];
    const moved = days.length && isLocalDate(startDate) && isLocalDate(values.startDate)
      ? [...new Set([...days.filter((d) => d !== weekday(values.startDate)), weekday(startDate)])].sort()
      : days;
    set({ startDate, repeatDays: moved, ...patch });
  };

  const clock = { timezone: settings.timezone, defaultTime: settings.defaultReminderTime };
  const timed = !values.allDay && Boolean(values.startTime);
  const rules = values.reminders as ReminderRuleInput[];
  const timing = { allDay: !timed, startTime: values.startTime };
  const plan = values.startDate ? planReminders(rules, timing, values.startDate, clock, now) : [];
  const coming = plan.filter((p) => p.state === "ok").map((p) => p.at!);
  const missed = plan.filter((p) => p.state !== "ok");
  const today = localNow(now, settings.timezone).date;
  const over = values.startDate !== "" && values.startDate < today && values.repeat === "NONE";

  // A date or time written in the title, offered for a new event.
  const found = event ? null : readQuickDate(values.title, today, localNow(now, settings.timezone).time);
  const applyFound = () => {
    if (!found) return;
    const timing = found.time
      ? { allDay: false, startTime: found.time, endTime: values.endTime && values.endTime > found.time ? values.endTime : null }
      : {};
    changeDate(found.date ?? values.startDate, { title: found.rest || values.title, ...timing });
  };

  // "Until done" reminders that come after the date.
  const chased = Boolean(values.untilDone) && values.startDate !== "" && (values.repeat !== "NONE" || addDays(values.startDate, FOLLOW_UP_DAYS) >= today);

  /** Reminders that still fit, offered when every chosen one is already past. */
  const suggestions = () => {
    const quarter = QUARTER_HOURS.filter((t) => values.startDate === today && toInstant(today, t, settings.timezone).getTime() > now.getTime() + 5 * 60_000)[0];
    const list: ReminderRuleInput[] = [
      ...(timed ? [{ kind: "MINUTES" as const, minutesBefore: 60 }, { kind: "MINUTES" as const, minutesBefore: 15 }] : []),
      { kind: "DAYS", daysBefore: 0 },
      ...(quarter ? [{ kind: "DAYS" as const, daysBefore: 0, timeOfDay: quarter }] : []),
    ];
    return planReminders(list, timing, values.startDate, clock, now).filter((p) => p.state === "ok").slice(0, 2);
  };

  async function save(scope: "one" | "future", ignoreMissed = false) {
    const parsed = eventInput.safeParse(values);
    if (!parsed.success) {
      const found: Record<string, string> = {};
      for (const issue of parsed.error.issues) found[String(issue.path[0])] ??= issue.message;
      setErrors(found);
      if (found.location || found.description || found.repeatUntil) setMore(true);
      return;
    }
    if (!ignoreMissed && !over && values.repeat === "NONE" && rules.length > 0 && coming.length === 0) {
      setAsking(true);
      return;
    }
    setBusy(true);
    try {
      if (event) await request(`/api/events/${event.id}`, "PATCH", { scope, date: event.date, data: values });
      else {
        const created = await request<{ id: string }>("/api/events", "POST", values);
        if (prefill?.noteId) await request(`/api/notes/${prefill.noteId}`, "PATCH", { eventId: created.id });
      }
      await refresh();
      onClose();
      ui.toast(
        coming.length
          ? `Saved. You'll be reminded ${describeInstants(coming, settings.timezone)}${chased ? ", then every day after the date until it is done" : ""}.`
          : chased ? "Saved. You'll be reminded every day after the date until it is done." : "Saved, without a reminder.",
      );
    } catch (error) {
      if (error instanceof RequestError && error.field) setErrors({ [error.field.split(".").at(-1)!]: error.message });
      else ui.toast((error as Error).message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  const repeating = event && event.repeat !== "NONE";
  // "This one only" cannot change how often the event repeats.
  const canSplit = repeating && values.repeat === event.repeat && values.repeatUntil === event.repeatUntil && String(values.repeatDays ?? []) === String(event.repeatDays);

  const footer = !online ? (
    <p className="py-2 text-base text-muted">You are offline. Connect to the internet to save.</p>
  ) : canSplit ? (
    <div className="flex flex-col gap-2 sm:flex-row">
      <Button type="submit" form={FORM_ID} value="one" disabled={busy} className="flex-1">Save this one only</Button>
      <Button type="submit" form={FORM_ID} value="future" variant="primary" disabled={busy} className="flex-1">
        {event.isFirst ? "Save all" : "Save this and all future"}
      </Button>
    </div>
  ) : (
    <Button type="submit" form={FORM_ID} value="future" variant="primary" disabled={busy} className="w-full">
      {busy ? "Saving…" : event ? "Save changes" : "Save event"}
    </Button>
  );

  return (
    <Sheet open={open} onClose={onClose} title={event ? "Edit event" : "New event"} footer={footer}>
      <form
        id={FORM_ID}
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          const button = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
          void save(button?.value === "one" ? "one" : "future");
        }}
      >
        <div>
        <Field label="Title" error={errors.title}>
          {(p) => (
            <Input
              {...p} autoFocus maxLength={120} autoComplete="off" enterKeyHint="done" value={values.title}
              onChange={(e) => set({ title: e.target.value })} className="text-lg font-semibold"
            />
          )}
        </Field>
        {found && (
          <Button className="mt-2" onClick={applyFound}>
            <CalendarCheck aria-hidden className="size-4.5 shrink-0" />
            <span className="tabular">
              Set {[found.date && shortDate(found.date), found.time && displayTime(found.time)].filter(Boolean).join(", ")}
            </span>
          </Button>
        )}
        </div>

        <div>
          <Field label="Date" error={errors.startDate}>
            {(p) => <Input {...p} type="date" value={values.startDate} onChange={(e) => changeDate(e.target.value)} className="tabular" />}
          </Field>
          <div className="mt-1.5">
            <SwitchRow
              label="All day" checked={values.allDay ?? true}
              onChange={(allDay) => set({
                allDay, startTime: allDay ? null : (values.startTime ?? "10:00"), endTime: allDay ? null : values.endTime,
                reminders: allDay ? rules.filter((r) => r.kind === "DAYS") : rules,
              })}
            />
          </div>
          {!values.allDay && (
            <div className="mt-1.5 flex gap-3">
              <Field label="Starts" error={errors.startTime} className="flex-1">
                {(p) => <Input {...p} type="time" value={values.startTime ?? ""} onChange={(e) => set({ startTime: e.target.value || null })} className="tabular" />}
              </Field>
              <Field label="Ends (optional)" error={errors.endTime} className="flex-1">
                {(p) => <Input {...p} type="time" value={values.endTime ?? ""} onChange={(e) => set({ endTime: e.target.value || null })} className="tabular" />}
              </Field>
            </div>
          )}
        </div>

        <fieldset>
          <legend className="mb-1 text-sm font-medium text-muted">Reminders</legend>
          <RulesEditor rules={rules} onChange={(reminders) => set({ reminders })} defaultTime={settings.defaultReminderTime} timed={timed} />
          {errors.reminders && <p role="alert" className="mt-1 text-sm text-danger">{errors.reminders}</p>}
          {over ? (
            <p className="mt-2 text-sm text-muted">{chased ? "This date has passed. You'll be reminded every day until it is done." : "This date has passed, so no reminder will be sent."}</p>
          ) : asking ? (
            <TooLate
              suggestions={suggestions().map((s) => ({ label: describeRule(s.rule, settings.defaultReminderTime), use: () => set({ reminders: [s.rule] }) }))}
              chased={chased}
              onSaveAnyway={() => void save("future", true)}
            />
          ) : (
            coming.length > 0 && (
              <p className="mt-2 flex items-start gap-2 rounded-xl bg-marigold-soft px-3 py-2.5 text-base">
                <Knot className="shrink-0" />
                <span className="tabular">You&apos;ll be reminded {describeInstants(coming, settings.timezone)}{chased && ", then every day after the date until it is done"}.</span>
              </p>
            )
          )}
          {!asking && !over && coming.length > 0 && missed.length > 0 && (
            <p className="mt-1.5 text-sm text-muted">
              Skipped because {missed.length === 1 ? "its time has" : "their times have"} passed: {missed.map((m) => describeRule(m.rule, settings.defaultReminderTime)).join("; ")}
            </p>
          )}
          <div className="mt-2.5">
            <SwitchRow
              label="Keep reminding until done" checked={values.untilDone ?? false} onChange={(untilDone) => set({ untilDone })}
              hint="After the date, one reminder a day for up to 7 days. It stops when you tap Mark as done."
            />
          </div>
        </fieldset>

        <Field label="Category">
          {(p) => (
            <Select {...p} value={values.categoryId ?? ""} onChange={(e) => set({ categoryId: e.target.value || null })}>
              <option value="">No category</option>
              {settings.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          )}
        </Field>

        {more ? (
          <>
            <Field label="Repeat">
              {(p) => (
                <Select {...p} value={values.repeat} onChange={(e) => set({ repeat: e.target.value as RepeatKind, repeatUntil: null })}>
                  {REPEATS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </Select>
              )}
            </Field>
            {values.repeat === "WEEKLY" && isLocalDate(values.startDate) && (
              <WeekdayPicker
                days={values.repeatDays ?? []} start={weekday(values.startDate)} weekStart={settings.weekStart}
                onChange={(repeatDays) => set({ repeatDays })}
              />
            )}
            {values.repeat !== "NONE" && (
              <div>
                <Segmented
                  label="Repeat ends" value={values.repeatUntil ? "date" : "never"}
                  options={[{ value: "never", label: "No end" }, { value: "date", label: "Ends on a date" }]}
                  onChange={(v) => set({ repeatUntil: v === "date" ? addDays(values.startDate, 30) : null })}
                />
                {values.repeatUntil && (
                  <Field label="Last date" error={errors.repeatUntil} className="mt-3">
                    {(p) => <Input {...p} type="date" min={values.startDate} value={values.repeatUntil ?? ""} onChange={(e) => set({ repeatUntil: e.target.value || null })} />}
                  </Field>
                )}
              </div>
            )}
            <Field label="Place" error={errors.location}>
              {(p) => <Input {...p} maxLength={200} value={values.location} onChange={(e) => set({ location: e.target.value })} />}
            </Field>
            <Field label="Details" error={errors.description}>
              {(p) => <Textarea {...p} rows={3} maxLength={2000} value={values.description} onChange={(e) => set({ description: e.target.value })} />}
            </Field>
          </>
        ) : (
          <Button variant="plain" className="-ml-3 self-start px-3" onClick={() => setMore(true)}>Add repeat, place or details</Button>
        )}
      </form>
    </Sheet>
  );
}

/** Several days a week, for classes or work. The first date's day is always chosen. */
function WeekdayPicker({ days, start, weekStart, onChange }: { days: number[]; start: number; weekStart: number; onChange: (days: number[]) => void }) {
  const chosen = new Set([...days, start]);
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium text-muted">On these days</legend>
      <div className="grid grid-cols-7 gap-1">
        {weekdayNames(weekStart).map((name, i) => {
          const day = (weekStart + i) % 7;
          return (
            <button
              key={name} type="button" aria-pressed={chosen.has(day)} aria-label={name} disabled={day === start}
              onClick={() => onChange([...chosen].filter((d) => d !== day).concat(chosen.has(day) ? [] : [day]).sort())}
              className={clsx("min-h-11 rounded-xl text-sm font-semibold", chosen.has(day) ? "bg-primary text-on-primary" : "bg-sunken")}
            >
              {name.slice(0, 3)}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function TooLate({ suggestions, chased, onSaveAnyway }: { suggestions: { label: string; use: () => void }[]; chased: boolean; onSaveAnyway: () => void }) {
  return (
    <div role="alert" className="mt-2 rounded-xl bg-marigold-soft p-3.5">
      <p className="text-base font-semibold">These reminder times have already passed</p>
      <p className="mt-0.5 text-base">
        {!suggestions.length ? "The event starts too soon for a reminder." : chased ? "You would hear nothing until the day after. Add one of these?" : "Your phone would stay silent. Use one of these instead:"}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {suggestions.map((s) => <Button key={s.label} variant="primary" onClick={s.use}>{s.label}</Button>)}
        <Button className="bg-surface" onClick={onSaveAnyway}>{chased ? "Save anyway" : "Save without a reminder"}</Button>
      </div>
    </div>
  );
}
