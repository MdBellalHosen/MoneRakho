"use client";

import { Bell, Check, Search, Settings, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/client/api";
import { useNow, useSettings } from "@/lib/client/hooks";
import { getPushState, type PushState } from "@/lib/client/push";
import { monthName, parts, relativeDay, longDate, shortDate, weekdayName } from "@/lib/dates";
import { describeInstant } from "@/lib/reminders/rules";
import type { EventDetailDto, HealthDto, HomeDto, OccurrenceDto } from "@/lib/types";
import { DayList } from "../events/day-list";
import { EventRow, timeLabel } from "../events/event-row";
import { useDone } from "../events/use-done";
import { NoteCard } from "../notes/note-card";
import { Page } from "../page";
import { Thread } from "../thread";
import { Button, buttonClass, IconButton } from "../ui/button";
import { EmptyState, LoadError } from "../ui/controls";
import { useUi } from "../ui-provider";

export function HomePage() {
  const ui = useUi();
  const { data: settings } = useSettings();
  const { data, error, mutate } = useSWR<HomeDto>("/api/home", fetcher, { refreshInterval: 5 * 60_000 });

  if (error && !data) return <Page title="Home"><LoadError error={error} onRetry={() => void mutate()} /></Page>;
  if (!data || !settings) return <HomeSkeleton />;

  const { today, next, health, pinned } = data;
  // The next event already has the big panel.
  const later = data.week.filter((e) => !(next && e.id === next.id && e.date === next.date));

  return (
    <Page
      title={weekdayName(today)}
      sub={`${parts(today).day} ${monthName(today)} ${parts(today).year}`}
      actions={
        <>
          <IconButton label="Search" onClick={ui.openSearch}><Search className="size-5.5" /></IconButton>
          <Link
            href="/notifications"
            aria-label={health.unread ? `Reminders, ${health.unread} new` : "Reminders"}
            className="relative inline-flex size-11 items-center justify-center rounded-full text-muted transition-colors hover:bg-sunken hover:text-text"
          >
            <Bell className={health.unread ? "bell-once size-5.5" : "size-5.5"} />
            {health.unread > 0 && (
              <span aria-hidden className="tabular absolute top-1 right-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-marigold px-1 text-xs font-bold text-on-marigold">
                {Math.min(health.unread, 99)}
              </span>
            )}
          </Link>
          <Link href="/settings" aria-label="Settings" className="inline-flex size-11 items-center justify-center rounded-full text-muted hover:bg-sunken hover:text-text sm:hidden">
            <Settings className="size-5.5" />
          </Link>
        </>
      }
    >
      <HealthWarning health={health} timezone={settings.timezone} />
      <div className="grid gap-x-10 gap-y-9 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0 space-y-9">
          {data.notDone.length > 0 && <NotDone events={data.notDone} today={today} />}
          {next ? <NextEvent event={next} today={today} timezone={settings.timezone} /> : (
            <div className="rounded-3xl bg-surface px-5 py-2 sm:px-7">
              <EmptyState title="Nothing to remember yet" text="Add an event, and your phone will remind you 2 days before and 1 day before.">
                <Button variant="primary" onClick={() => ui.newEvent()}>Add an event</Button>
              </EmptyState>
            </div>
          )}
          <section>
            <h2 className="mb-1 text-section font-semibold">Next 7 days</h2>
            {later.length ? <DayList events={later} today={today} /> : (
              <p className="py-2 text-base text-muted">{next && data.week.length ? "Nothing else in the next 7 days." : "Nothing in the next 7 days."}</p>
            )}
          </section>
        </div>
        <section className="min-w-0">
          <h2 className="mb-3 text-section font-semibold">Pinned notes</h2>
          {pinned.length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">{pinned.map((n) => <NoteCard key={n.id} note={n} />)}</div>
          ) : (
            <p className="text-base text-muted">Pin a note to keep it here.</p>
          )}
        </section>
      </div>
    </Page>
  );
}

function NextEvent({ event, today, timezone }: { event: EventDetailDto; today: string; timezone: string }) {
  const ui = useUi();
  const now = useNow();
  return (
    <section aria-label="Next event" className="rounded-3xl bg-surface p-5 sm:p-7">
      <button type="button" onClick={() => ui.openEvent(event.id, event.date)} className="block w-full rounded-xl text-left">
        <p className="text-section font-semibold text-primary first-letter:uppercase">{relativeDay(event.date, today)}</p>
        <h2 className="mt-0.5 text-title font-bold wrap-anywhere">{event.title}</h2>
        <p className="tabular mt-1 text-base text-muted">{[longDate(event.date), timeLabel(event), event.location].filter(Boolean).join(", ")}</p>
      </button>
      <div className="mt-6">
        <Thread date={event.date} startTime={event.startTime} reminders={event.reminders} timezone={timezone} now={now} />
      </div>
      {event.reminders.length === 0 && <p className="mt-4 text-base text-muted">No reminder is set for this event.</p>}
    </section>
  );
}

/** Things whose date passed. They stay here until they are done. */
function NotDone({ events, today }: { events: OccurrenceDto[]; today: string }) {
  const setDone = useDone();
  return (
    <section>
      <h2 className="mb-1 text-section font-semibold">Not done yet</h2>
      <ul className="divide-y divide-line">
        {events.map((e) => (
          <li key={`${e.id}-${e.date}`} className="flex items-center gap-4 py-1">
            <div className="min-w-0 flex-1"><EventRow event={e} note={`${relativeDay(e.date, today)}, ${shortDate(e.date)}`} /></div>
            <Button aria-label={`Done: ${e.title}`} onClick={() => void setDone(e, true)}><Check className="size-5" /> Done</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The app is useless if reminders cannot arrive, so say it here and say how to fix it. */
function HealthWarning({ health, timezone }: { health: HealthDto; timezone: string }) {
  const [push, setPush] = useState<PushState | null>(null);
  useEffect(() => {
    void getPushState().then(setPush, () => setPush("unsupported"));
  }, []);

  if (health.devices === 0) {
    const install = push === "needs-install";
    return (
      <Warning title="Reminders cannot reach your phone yet">
        <p>{install ? "Add this app to your Home Screen first, then turn on notifications inside it." : "Notifications are not turned on for any device."}</p>
        <Link href="/settings#notifications" className={buttonClass("primary", "mt-3")}>{install ? "Show me how" : "Set up notifications"}</Link>
      </Warning>
    );
  }
  if (health.stale)
    return (
      <Warning title="The reminder check is not running">
        <p>
          {health.lastCheck ? `The last check was ${describeInstant(new Date(health.lastCheck), timezone)}.` : "It has never run."} Reminders will not be sent until it runs again.
          Open your project on Vercel and check the schedule called send-reminders.
        </p>
      </Warning>
    );
  return null;
}

function Warning({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="alert" className="mb-7 flex gap-3 rounded-2xl bg-marigold-soft p-4 sm:p-5">
      <TriangleAlert aria-hidden className="mt-0.5 size-5.5 shrink-0 text-marigold-text" />
      <div className="min-w-0 text-base">
        <p className="font-semibold">{title}</p>
        {children}
      </div>
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div aria-label="Loading" className="mx-auto w-full max-w-5xl px-5 pt-5 sm:px-8 sm:pt-8">
      <div className="skeleton h-9 w-40" />
      <div className="skeleton mt-2 h-5 w-52" />
      <div className="skeleton mt-6 h-56 w-full rounded-3xl" />
      <div className="skeleton mt-9 h-6 w-32" />
      {[0, 1, 2].map((i) => <div key={i} className="skeleton mt-4 h-12 w-full" />)}
    </div>
  );
}
