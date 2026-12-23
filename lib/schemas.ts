import { z } from "zod";
import { COLOR_KEYS, ICON_KEYS } from "./categories";
import { MAX_DAYS_BEFORE, MAX_REMINDERS } from "./config";
import { isLocalDate, isLocalTime, weekday } from "./dates";

export const localDate = z.string().refine(isLocalDate, "Choose a date that exists");
export const localTime = z.string().refine(isLocalTime, "Choose a time");

/** The server checks every 15 minutes, so reminder times use the same steps. */
const quarterHour = localTime.refine((t) => Number(t.slice(3)) % 15 === 0, "Use 15-minute steps");

export const reminderRule = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("DAYS"),
    daysBefore: z.number().int().min(0).max(MAX_DAYS_BEFORE),
    /** Left out means "use the default reminder time from Settings" */
    timeOfDay: quarterHour.nullish(),
  }),
  z.object({
    kind: z.literal("MINUTES"),
    minutesBefore: z.number().int().min(15).max(60 * 24).multipleOf(15),
  }),
]);
export type ReminderRuleInput = z.infer<typeof reminderRule>;

const ruleKey = (r: ReminderRuleInput) =>
  r.kind === "DAYS" ? `d${r.daysBefore}@${r.timeOfDay ?? ""}` : `m${r.minutesBefore}`;

export const reminderRules = z
  .array(reminderRule)
  .max(MAX_REMINDERS, `Up to ${MAX_REMINDERS} reminders`)
  .refine((list) => new Set(list.map(ruleKey)).size === list.length, "Two reminders are the same");

/** The first date's own weekday is always one of them. Only that day is stored as an empty list. */
function weekDays(repeat: string, start: string, days: number[]) {
  if (repeat !== "WEEKLY") return [];
  const all = [...new Set([...days, weekday(start)])].sort();
  return all.length > 1 ? all : [];
}

export const eventInput = z
  .object({
    title: z
      .string()
      .transform((t) => t.replace(/\s+/g, " ").trim())
      .pipe(z.string().min(1, "Add a title").max(120, "Keep the title under 120 characters")),
    description: z.string().trim().max(2000).default(""),
    location: z.string().trim().max(200).default(""),
    categoryId: z.string().nullish(),
    allDay: z.boolean().default(true),
    startDate: localDate,
    startTime: localTime.nullish(),
    endTime: localTime.nullish(),
    repeat: z.enum(["NONE", "DAILY", "WEEKLY", "MONTHLY", "YEARLY"]).default("NONE"),
    repeatUntil: localDate.nullish(),
    repeatDays: z.array(z.number().int().min(0).max(6)).max(7).nullish(),
    reminders: reminderRules,
    untilDone: z.boolean().default(false),
  })
  .superRefine((e, ctx) => {
    if (!e.allDay && !e.startTime)
      ctx.addIssue({ code: "custom", path: ["startTime"], message: "Add a start time" });
    if (!e.allDay && e.startTime && e.endTime && e.endTime <= e.startTime)
      ctx.addIssue({ code: "custom", path: ["endTime"], message: "End time must be after the start time" });
    if (e.repeat !== "NONE" && e.repeatUntil && e.repeatUntil < e.startDate)
      ctx.addIssue({ code: "custom", path: ["repeatUntil"], message: "The end date is before the event" });
    if (e.allDay && e.reminders.some((r) => r.kind === "MINUTES"))
      ctx.addIssue({ code: "custom", path: ["reminders"], message: "Hour reminders need a start time" });
  })
  .transform((e) => ({
    ...e,
    repeatDays: weekDays(e.repeat, e.startDate, e.repeatDays ?? []),
    categoryId: e.categoryId || null,
    startTime: e.allDay ? null : (e.startTime ?? null),
    endTime: e.allDay ? null : (e.endTime ?? null),
    repeatUntil: e.repeat === "NONE" ? null : (e.repeatUntil ?? null),
  }));
export type EventInput = z.output<typeof eventInput>;
export type EventFormInput = z.input<typeof eventInput>;

export const eventScope = z.enum(["one", "future"]);
export const eventPatch = z.object({ scope: eventScope, date: localDate, data: eventInput });

export const undoDelete = z.discriminatedUnion("type", [
  z.object({ type: z.literal("event") }),
  z.object({ type: z.literal("exception"), date: localDate }),
  z.object({ type: z.literal("until"), repeatUntil: localDate.nullable() }),
]);
export type UndoDelete = z.infer<typeof undoDelete>;

export const notePatch = z.object({
  title: z.string().max(200).optional(),
  body: z.string().max(50_000).optional(),
  pinned: z.boolean().optional(),
  color: z.enum(COLOR_KEYS).nullish(),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).optional(),
  noteDate: localDate.nullish(),
  eventId: z.string().nullish(),
  isPrivate: z.boolean().optional(),
  archived: z.boolean().optional(),
  items: z
    .array(z.object({ text: z.string().max(500), done: z.boolean() }))
    .max(200)
    .optional(),
});
export type NotePatch = z.infer<typeof notePatch>;

export const noteView = z.enum(["active", "archive", "deleted"]);
export type NoteView = z.infer<typeof noteView>;

export const doneInput = z.object({ date: localDate, done: z.boolean() });

export const moveInput = z.object({ date: localDate, to: localDate });

export const settingsPatch = z.object({
  defaultReminderTime: quarterHour.optional(),
  defaultReminders: reminderRules.optional(),
  emailMode: z.enum(["ALWAYS", "ON_FAILURE"]).optional(),
  weekStart: z.union([z.literal(0), z.literal(1), z.literal(6)]).optional(),
  chatCanReadNotes: z.boolean().optional(),
  weeklyBackup: z.boolean().optional(),
});

export const categoryInput = z.object({
  name: z.string().trim().min(1, "Add a name").max(30),
  colorKey: z.enum(COLOR_KEYS),
  icon: z.enum(ICON_KEYS),
});

export const pushSubscription = z.object({
  endpoint: z.url().startsWith("https://"),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
  deviceName: z.string().trim().max(60).default("Device"),
});

export const snoozeInput = z.object({
  eventId: z.string(),
  date: localDate,
  option: z.enum(["hour", "evening", "tomorrow", "custom"]),
  /** Only for "custom" */
  day: localDate.optional(),
  time: quarterHour.optional(),
}).refine((s) => s.option !== "custom" || (s.day && s.time), "Choose a date and time");

export const chatInput = z.object({ message: z.string().trim().min(1).max(1000) });
