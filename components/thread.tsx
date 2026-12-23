import clsx from "clsx";
import { addDays, displayTime, localNow, parts, monthName, toInstant } from "@/lib/dates";
import type { ReminderDto } from "@/lib/types";

/**
 * The thread: tying a knot in a thread to remember something (আঁচলে গিঁট).
 * It runs from now to the event, with one marigold knot for each reminder.
 * Reminders for something that is not done yet come after the event. Only the next one is drawn.
 */

interface Stop {
  key: string;
  kind: "now" | "knot" | "event";
  at: number;
  label: string;
  sub?: string;
  state?: "sent" | "failed";
}

export interface ThreadProps {
  date: string;
  startTime: string | null;
  reminders: Pick<ReminderDto, "id" | "at" | "status" | "followUp">[];
  timezone: string;
  now: Date;
}

const dayLabel = (date: string) => `${parts(date).day} ${monthName(date).slice(0, 3)}`;

export function Thread({ date, startTime, reminders, timezone, now }: ThreadProps) {
  const today = localNow(now, timezone).date;
  const nextFollowUp = reminders.find((r) => r.followUp && r.status === "PENDING");
  const knots = reminders
    .filter((r) => r.status !== "SKIPPED" && !(r.followUp && r.status === "PENDING" && r !== nextFollowUp))
    .map((r): Stop => {
      const local = localNow(new Date(r.at), timezone);
      return {
        key: r.id,
        kind: "knot",
        at: new Date(r.at).getTime(),
        label: local.date === today ? "Today" : dayLabel(local.date),
        sub: displayTime(local.time),
        state: r.status === "SENT" ? "sent" : r.status === "FAILED" ? "failed" : undefined,
      };
    });
  const stops: Stop[] = [
    ...(date >= today || nextFollowUp ? [{ key: "now", kind: "now" as const, at: now.getTime(), label: "Now" }] : []),
    ...knots,
    {
      key: "event", kind: "event" as const, label: dayLabel(date), sub: startTime ? displayTime(startTime) : "All day",
      at: (startTime ? toInstant(date, startTime, timezone) : toInstant(addDays(date, 1), "00:00", timezone)).getTime(),
    },
  ].sort((a, b) => a.at - b.at);

  const spoken = [
    ...knots.map((k) => `${k.state === "sent" ? "Reminder sent" : k.state === "failed" ? "Reminder failed" : "Reminder"} ${k.label}, ${k.sub}`),
    `Event ${dayLabel(date)}, ${startTime ? displayTime(startTime) : "all day"}`,
  ].join(". ");

  return (
    <div role="img" aria-label={spoken} className="no-scrollbar -mx-1 overflow-x-auto px-1">
      <ol aria-hidden className="flex w-full">
        {stops.map((stop, i) => (
          <li key={stop.key} className="relative flex min-w-15 flex-1 flex-col items-center text-center">
            {i > 0 && (
              // A slightly slack thread between two stops.
              <svg
                viewBox="0 0 100 20" preserveAspectRatio="none"
                className={clsx("absolute top-1 right-1/2 h-5 w-full", stop.at <= now.getTime() ? "text-line" : "text-muted")}
              >
                <path d="M0 8 Q 50 21 100 8" fill="none" stroke="currentColor" strokeWidth="1.75" vectorEffect="non-scaling-stroke" />
              </svg>
            )}
            <span className="relative z-10 flex h-6 items-center justify-center">
              <Mark kind={stop.kind} state={stop.state} />
            </span>
            <span
              className={clsx(
                "tabular mt-2 text-sm leading-tight font-semibold whitespace-nowrap",
                stop.kind === "now" && "font-medium text-muted",
                stop.state === "failed" && "text-danger",
              )}
            >
              {stop.label}
            </span>
            <span className="tabular text-sm leading-tight whitespace-nowrap text-muted">
              {stop.state === "sent" ? "Sent" : stop.state === "failed" ? "Failed" : stop.sub}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Mark({ kind, state }: { kind: Stop["kind"]; state?: Stop["state"] }) {
  if (kind === "now") return <span className="size-2.5 rounded-full bg-muted ring-4 ring-surface" />;
  if (kind === "event")
    return <span className="size-5 rounded-full border-[5px] border-primary bg-surface" />;
  return (
    <svg viewBox="0 0 24 24" className={clsx("size-6", state === "sent" && "opacity-45")}>
      <rect x="4" y="5" width="16" height="14" rx="6.5" fill={state === "failed" ? "var(--danger)" : "var(--marigold)"} />
      <path d="M9 5.5c-1 4 .5 9 3 13M15 5.5c1 4-.5 9-3 13" fill="none" stroke="var(--on-marigold)" strokeOpacity=".55" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

/** One knot on its own, used where a reminder is mentioned in text. */
export const Knot = ({ className }: { className?: string }) => (
  <span aria-hidden className={clsx("inline-flex", className)}>
    <Mark kind="knot" />
  </span>
);
