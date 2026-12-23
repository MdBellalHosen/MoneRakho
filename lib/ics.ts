import { formatInTimeZone } from "date-fns-tz";
import { addDays, parts, toInstant, weekday, type LocalDate } from "./dates";
import type { Prisma } from "./generated/prisma/client";
import { toRuleInput } from "./reminders/sync";
import { clockFrom, type AppSettings } from "./settings";
import { remindAt } from "./reminders/rules";

type ExportEvent = Prisma.EventGetPayload<{ include: { category: true; exceptions: true; rules: true } }>;

const escape = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");
const compact = (date: LocalDate) => date.replaceAll("-", "");
const utc = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");

/** Lines longer than 75 bytes are folded, as the iCalendar standard requires. */
function fold(line: string) {
  const out: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const bytes = Buffer.byteLength(char);
    if (size + bytes > 74) {
      out.push(current);
      current = "";
      size = 0;
    }
    current += char;
    size += bytes;
  }
  return [...out, current].join("\r\n ");
}

const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

function rrule(e: ExportEvent, until: string | null) {
  if (e.repeat === "NONE") return null;
  const { month, day } = parts(e.startDate);
  const anchor = e.anchorDay ?? day;
  // "The 31st, or the last day of a shorter month" = the last existing day among 28…31.
  const lastOf = anchor > 28 ? `BYMONTHDAY=${Array.from({ length: anchor - 27 }, (_, i) => 28 + i).join(",")};BYSETPOS=-1` : `BYMONTHDAY=${anchor}`;
  const rule = {
    DAILY: "FREQ=DAILY",
    WEEKLY: `FREQ=WEEKLY;BYDAY=${(e.repeatDays?.length ? e.repeatDays : [weekday(e.startDate)]).map((d) => DAYS[d]).join(",")}`,
    MONTHLY: `FREQ=MONTHLY;${lastOf}`,
    YEARLY: `FREQ=YEARLY;BYMONTH=${month};${lastOf}`,
  }[e.repeat];
  return `RRULE:${rule}${until ? `;UNTIL=${until}` : ""}`;
}

export function toIcs(events: ExportEvent[], settings: AppSettings, now = new Date()): string {
  const tz = settings.timezone;
  const offset = formatInTimeZone(now, tz, "xx");
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//MoneRakho//EN", "CALSCALE:GREGORIAN",
    "BEGIN:VTIMEZONE", `TZID:${tz}`, "BEGIN:STANDARD", "DTSTART:19700101T000000",
    `TZOFFSETFROM:${offset}`, `TZOFFSETTO:${offset}`, "END:STANDARD", "END:VTIMEZONE",
  ];
  for (const e of events) {
    const at = (date: LocalDate, time: string) => `;TZID=${tz}:${compact(date)}T${time.replace(":", "")}00`;
    const timed = !e.allDay && e.startTime;
    lines.push("BEGIN:VEVENT", `UID:${e.id}@monerakho`, `DTSTAMP:${utc(now)}`, `SUMMARY:${escape(e.title)}`);
    if (timed) {
      lines.push(`DTSTART${at(e.startDate, e.startTime!)}`);
      if (e.endTime) lines.push(`DTEND${at(e.startDate, e.endTime)}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${compact(e.startDate)}`, `DTEND;VALUE=DATE:${compact(addDays(e.startDate, 1))}`);
    }
    const rule = rrule(e, e.repeatUntil && (timed ? utc(toInstant(e.repeatUntil, "23:59", tz)) : compact(e.repeatUntil)));
    if (rule) lines.push(rule);
    for (const x of e.exceptions)
      lines.push(timed ? `EXDATE${at(x.occurrenceDate, e.startTime!)}` : `EXDATE;VALUE=DATE:${compact(x.occurrenceDate)}`);
    if (e.location) lines.push(`LOCATION:${escape(e.location)}`);
    if (e.description) lines.push(`DESCRIPTION:${escape(e.description)}`);
    if (e.category) lines.push(`CATEGORIES:${escape(e.category.name)}`);
    const start = toInstant(e.startDate, timed ? e.startTime! : "00:00", tz);
    for (const r of e.rules) {
      const when = remindAt(toRuleInput(r), e, e.startDate, clockFrom(settings));
      if (!when) continue;
      const minutes = Math.round((when.getTime() - start.getTime()) / 60_000);
      lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escape(e.title)}`);
      lines.push(`TRIGGER:${minutes < 0 ? "-" : ""}PT${Math.abs(minutes)}M`, "END:VALARM");
    }
    lines.push("END:VEVENT");
  }
  return [...lines, "END:VCALENDAR", ""].map(fold).join("\r\n");
}
