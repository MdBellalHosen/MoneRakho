import { addDays, localNow } from "./dates";
import { db } from "./db";
import { emailConfigured } from "./email/send";
import { getEvent, listOccurrences, nextEvents, notDoneEvents } from "./events";
import { getHealth } from "./health";
import { findNotes, toNoteSummary } from "./notes";
import { pushConfigured } from "./push/send";
import { getSettings } from "./settings";
import type { CategoryDto, HomeDto, SettingsDto } from "./types";

/** Used by the API and by the pages, which send this data with the first HTML. */

export async function loadSettings(): Promise<SettingsDto> {
  const [s, categories] = await Promise.all([getSettings(), db.category.findMany({ orderBy: { order: "asc" } })]);
  return {
    timezone: s.timezone,
    defaultReminderTime: s.defaultReminderTime,
    defaultReminders: s.defaultReminders,
    emailMode: s.emailMode,
    weekStart: s.weekStart as SettingsDto["weekStart"],
    chatCanReadNotes: s.chatCanReadNotes,
    weeklyBackup: s.weeklyBackup,
    backupSentAt: s.backupSentAt?.toISOString() ?? null,
    backupError: s.backupError,
    categories: categories.map(({ id, name, colorKey, icon }) => ({ id, name, colorKey, icon }) as CategoryDto),
    emailReady: emailConfigured(),
    pushReady: pushConfigured(),
    chatReady: Boolean(process.env.GEMINI_API_KEY),
  };
}

export async function loadHome(): Promise<HomeDto> {
  const today = localNow(new Date(), (await getSettings()).timezone).date;
  const [[next], week, notDone, notes, health] = await Promise.all([
    nextEvents(1),
    listOccurrences(today, addDays(today, 7)),
    notDoneEvents(today),
    findNotes({ take: 50 }),
    getHealth(),
  ]);
  return {
    today,
    next: next ? await getEvent(next.id, next.date) : null,
    week,
    notDone,
    pinned: notes.filter((n) => n.pinned).map(toNoteSummary),
    health,
  };
}
