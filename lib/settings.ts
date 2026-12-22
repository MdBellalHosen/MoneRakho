import { DEFAULT_TIMEZONE } from "./config";
import { db } from "./db";
import type { Clock } from "./reminders/rules";
import { reminderRules, type ReminderRuleInput } from "./schemas";

export async function getSettings() {
  const row = await db.settings.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, timezone: DEFAULT_TIMEZONE },
  });
  return { ...row, defaultReminders: reminderRules.parse(row.defaultReminders) as ReminderRuleInput[] };
}
export type AppSettings = Awaited<ReturnType<typeof getSettings>>;

export const clockFrom = (s: Pick<AppSettings, "timezone" | "defaultReminderTime">): Clock => ({
  timezone: s.timezone,
  defaultTime: s.defaultReminderTime,
});
