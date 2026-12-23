import { db } from "@/lib/db";
import { loadSettings } from "@/lib/page-data";
import { syncEventReminders } from "@/lib/reminders/sync";
import { settingsPatch } from "@/lib/schemas";
import { withAuth } from "@/lib/session";
import { clockFrom, getSettings } from "@/lib/settings";

export const GET = withAuth(loadSettings);

export const PATCH = withAuth(async (request) => {
  const patch = settingsPatch.parse(await request.json());
  const before = await getSettings();
  await db.settings.update({ where: { id: 1 }, data: patch });

  // Reminders without their own time follow the default time, so move the waiting ones.
  if (patch.defaultReminderTime && patch.defaultReminderTime !== before.defaultReminderTime) {
    const clock = clockFrom({ ...before, defaultReminderTime: patch.defaultReminderTime });
    const events = await db.event.findMany({
      where: { deletedAt: null, OR: [{ untilDone: true }, { rules: { some: { kind: "DAYS", timeOfDay: null } } }] },
      select: { id: true },
    });
    for (const { id } of events) await db.$transaction((tx) => syncEventReminders(tx, id, clock));
  }
  return loadSettings();
});
