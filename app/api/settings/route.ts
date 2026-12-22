import { db } from "@/lib/db";
import { emailConfigured } from "@/lib/email/send";
import { pushConfigured } from "@/lib/push/send";
import { syncEventReminders } from "@/lib/reminders/sync";
import { settingsPatch } from "@/lib/schemas";
import { withAuth } from "@/lib/session";
import { clockFrom, getSettings } from "@/lib/settings";
import type { CategoryDto, SettingsDto } from "@/lib/types";

async function read(): Promise<SettingsDto> {
  const [s, categories] = await Promise.all([getSettings(), db.category.findMany({ orderBy: { order: "asc" } })]);
  return {
    timezone: s.timezone,
    defaultReminderTime: s.defaultReminderTime,
    defaultReminders: s.defaultReminders,
    emailMode: s.emailMode,
    weekStart: s.weekStart as SettingsDto["weekStart"],
    chatCanReadNotes: s.chatCanReadNotes,
    categories: categories.map(({ id, name, colorKey, icon }) => ({ id, name, colorKey, icon }) as CategoryDto),
    emailReady: emailConfigured(),
    pushReady: pushConfigured(),
    chatReady: Boolean(process.env.GEMINI_API_KEY),
  };
}

export const GET = withAuth(read);

export const PATCH = withAuth(async (request) => {
  const patch = settingsPatch.parse(await request.json());
  const before = await getSettings();
  await db.settings.update({ where: { id: 1 }, data: patch });

  // Reminders without their own time follow the default time, so move the waiting ones.
  if (patch.defaultReminderTime && patch.defaultReminderTime !== before.defaultReminderTime) {
    const clock = clockFrom({ ...before, defaultReminderTime: patch.defaultReminderTime });
    const events = await db.event.findMany({
      where: { deletedAt: null, rules: { some: { kind: "DAYS", timeOfDay: null } } },
      select: { id: true },
    });
    for (const { id } of events) await db.$transaction((tx) => syncEventReminders(tx, id, clock));
  }
  return read();
});
