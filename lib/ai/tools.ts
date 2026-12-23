import { z } from "zod";
import { addDays, diffDays, displayTime, isLocalDate, isLocalTime, listWeekdays, relativeDay, shortDate, weekdayName, type LocalDate } from "../dates";
import { getEvent, listOccurrences, nextEvents, searchEvents } from "../events";
import { findNotes } from "../notes";
import { describeInstant } from "../reminders/rules";
import type { AppSettings } from "../settings";
import type { DraftEventDto, OccurrenceDto } from "../types";
import { findHelp, helpTopics } from "./help";

/** What the tools collected during one question. The chat shows these as cards. */
export interface ToolContext {
  settings: AppSettings;
  today: LocalDate;
  events: OccurrenceDto[];
  draft: DraftEventDto | null;
  noteIds: string[];
}

const date = z.string().refine(isLocalDate, "Use a real date in the form YYYY-MM-DD");
const object = (properties: Record<string, unknown>, required: string[]) => ({ type: "object", properties, required });
const dateParam = (description: string) => ({ type: "string", description: `${description}, as YYYY-MM-DD` });

export const toolDeclarations = () => [
  {
    type: "function" as const,
    name: "find_events",
    description: "Finds saved events between two dates. For one date, use the same date twice. `text` filters by title, place or description.",
    parameters: object({ from: dateParam("First date"), to: dateParam("Last date"), text: { type: "string" } }, ["from", "to"]),
  },
  {
    type: "function" as const,
    name: "search_events",
    description: "Finds saved events by name when the date is not known. Try the English spelling and the Bangla spelling if the first search is empty.",
    parameters: object({ text: { type: "string", description: "One or two important words from the title" } }, ["text"]),
  },
  {
    type: "function" as const,
    name: "get_next_events",
    description: "Returns the next upcoming events, nearest first.",
    parameters: object({ count: { type: "integer", description: "1 to 10" } }, ["count"]),
  },
  {
    type: "function" as const,
    name: "get_reminders",
    description: "Returns when the notifications for one event will be sent, or were sent. Get event_id and date from another tool first.",
    parameters: object({ event_id: { type: "string" }, date: dateParam("Date of the event") }, ["event_id", "date"]),
  },
  {
    type: "function" as const,
    name: "search_notes",
    description: "Finds saved notes and checklists. Leave text empty to list the newest notes.",
    parameters: object({ text: { type: "string" } }, []),
  },
  {
    type: "function" as const,
    name: "get_app_help",
    description: "Returns the official instructions for using this app. Use it for every 'how do I' question.",
    parameters: object({ topic: { type: "string", enum: helpTopics() } }, ["topic"]),
  },
  {
    type: "function" as const,
    name: "draft_event",
    description: "Prepares a new event as a card for the person to confirm. It does not save anything.",
    parameters: object(
      {
        title: { type: "string" },
        date: dateParam("Date of the event"),
        start_time: { type: "string", description: "24-hour time as HH:MM. Leave out for an all-day event" },
        location: { type: "string" },
      },
      ["title", "date"],
    ),
  },
];

const describe = (o: OccurrenceDto, today: LocalDate) => ({
  event_id: o.id,
  title: o.title,
  date: o.date,
  weekday: weekdayName(o.date),
  when: relativeDay(o.date, today),
  ...(o.done ? { status: "done" } : o.untilDone && o.date < today ? { status: "not done yet" } : {}),
  time: o.startTime ? displayTime(o.startTime) + (o.endTime ? ` to ${displayTime(o.endTime)}` : "") : "all day",
  ...(o.location ? { location: o.location } : {}),
  ...(o.category ? { category: o.category.name } : {}),
  ...(o.repeat !== "NONE" ? { repeats: o.repeatDays.length ? `every ${listWeekdays(o.repeatDays)}` : o.repeat.toLowerCase() } : {}),
});

/** Runs one tool. Errors go back to the model as text, so it can correct itself. */
export async function runTool(name: string, args: unknown, ctx: ToolContext): Promise<unknown> {
  const { today } = ctx;
  const found = (list: OccurrenceDto[]) => {
    for (const o of list) if (!ctx.events.some((e) => e.id === o.id && e.date === o.date)) ctx.events.push(o);
    return list.length ? { events: list.map((o) => describe(o, today)) } : { events: [], message: "Nothing is saved for this" };
  };

  try {
    switch (name) {
      case "find_events": {
        const a = z.object({ from: date, to: date, text: z.string().nullish() }).parse(args);
        const to = diffDays(a.from, a.to) > 400 ? addDays(a.from, 400) : a.to;
        return found((await listOccurrences(a.from, to, a.text?.trim() || undefined)).slice(0, 30));
      }
      case "search_events":
        return found(await searchEvents(z.object({ text: z.string().trim().min(1) }).parse(args).text, today, 8));
      case "get_next_events":
        return found(await nextEvents(z.object({ count: z.coerce.number().int().min(1).max(10).catch(3) }).parse(args).count));
      case "get_reminders": {
        const a = z.object({ event_id: z.string(), date }).parse(args);
        const event = await getEvent(a.event_id, a.date);
        const list = event.reminders.filter((r) => r.status !== "SKIPPED" && !(r.followUp && r.status === "PENDING"));
        return {
          event: describe(event, today),
          reminders: list.map((r) => ({
            time: describeInstant(new Date(r.at), ctx.settings.timezone),
            status: { PENDING: "will be sent", SENDING: "being sent", SENT: "sent", FAILED: "could not be sent", SKIPPED: "skipped" }[r.status],
          })),
          ...(event.untilDone && !event.done ? { after_the_date: "One reminder every day for up to 7 days, until the person marks it as done" } : {}),
          ...(list.length ? {} : { message: "No reminder is waiting for this event" }),
        };
      }
      case "search_notes": {
        if (!ctx.settings.chatCanReadNotes)
          return { error: "Note access is off. The person can turn it on in Settings, Chat, 'Chat can read my notes'" };
        const text = z.object({ text: z.string().nullish() }).parse(args).text?.trim();
        // Private notes are filtered in the database query and never reach the model.
        const notes = await findNotes({ text: text || undefined, includePrivate: false, take: 5 });
        ctx.noteIds.push(...notes.map((n) => n.id));
        if (notes.length === 0) return { notes: [], message: "No matching note is available to the chat" };
        return {
          notes: notes.map((n) => ({
            title: n.title || "Untitled note",
            text: n.body.slice(0, 2000),
            ...(n.items.length ? { checklist: n.items.map((i) => `${i.done ? "[done]" : "[open]"} ${i.text}`) } : {}),
            ...(n.noteDate ? { date: shortDate(n.noteDate) } : {}),
          })),
        };
      }
      case "get_app_help": {
        const sections = findHelp(z.object({ topic: z.string() }).parse(args).topic);
        return sections.length ? { sections } : { message: "No instructions found", topics: helpTopics() };
      }
      case "draft_event": {
        const a = z
          .object({ title: z.string().trim().min(1).max(120), date, start_time: z.string().nullish(), location: z.string().max(200).nullish() })
          .parse(args);
        if (a.date < today) return { error: `That date has passed. Today is ${today}` };
        const startTime = a.start_time && isLocalTime(a.start_time) ? a.start_time : null;
        ctx.draft = { title: a.title, date: a.date, startTime, location: a.location ?? "" };
        return { message: "The card is on the screen. It is not saved yet. The person must tap Add" };
      }
      default:
        return { error: `There is no tool called ${name}` };
    }
  } catch (error) {
    if (error instanceof z.ZodError) return { error: error.issues[0].message };
    return { error: (error as Error).message };
  }
}
