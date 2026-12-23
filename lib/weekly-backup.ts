import { copyName, exportData } from "./backup";
import { addDays, localNow, startOfWeek, toInstant } from "./dates";
import { db } from "./db";
import { sendEmail } from "./email/send";
import type { AppSettings } from "./settings";

const HOUR = 3_600_000;
/** Resend accepts 40 MB per email, and the file grows by a third when it is attached. */
const MAX_BYTES = 25_000_000;

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** True while the newest copy is at most one week and one day old. */
export const hasRecentBackup = (s: Pick<AppSettings, "weeklyBackup" | "backupSentAt">, now: Date) =>
  s.weeklyBackup && s.backupSentAt !== null && now.getTime() - s.backupSentAt.getTime() < 8 * 24 * HOUR;

/** Emails the same file as Settings, "Everything (JSON)". Returns the reason when it did not work. */
export async function sendBackup(timezone: string, now = new Date(), send = sendEmail): Promise<string | null> {
  let error: string | null;
  try {
    const data = await exportData();
    const text = JSON.stringify(data, null, 2);
    error =
      Buffer.byteLength(text) > MAX_BYTES
        ? "The copy is too large for email. Download it in Settings"
        : await send({
            subject: "Your weekly MoneRakho copy",
            lines: [
              `${count(data.events.length, "event")} and ${count(data.notes.length, "note")} are in the attached file.`,
              "Keep this email. To bring the data back, open Settings, Your data, Restore from a copy, and choose the file.",
              "The file contains all your notes, also the private ones. Do not forward it.",
            ],
            path: "/settings#data",
            button: "Open Settings",
            key: `backup-${now.toISOString()}`,
            attachment: { filename: copyName(now, timezone), text },
          });
  } catch (e) {
    console.error(e);
    error = "The copy could not be made";
  }
  await db.settings.update({
    where: { id: 1 },
    data: error ? { backupTriedAt: now, backupError: error } : { backupTriedAt: now, backupSentAt: now, backupError: null },
  });
  return error;
}

/** Sunday from 9:00 AM. A failed copy is tried again every hour until it works. */
export async function sendWeeklyBackup(settings: AppSettings, now: Date, send = sendEmail) {
  if (!settings.weeklyBackup) return;
  const thisWeek = startOfWeek(localNow(now, settings.timezone).date, 0);
  const sunday = toInstant(thisWeek, "09:00", settings.timezone);
  const dueSince = sunday <= now ? sunday : toInstant(addDays(thisWeek, -7), "09:00", settings.timezone);

  // One statement, so only one of two schedulers can take this week's copy.
  const claimed = await db.settings.updateMany({
    where: {
      id: 1,
      weeklyBackup: true,
      AND: [
        { OR: [{ backupSentAt: null }, { backupSentAt: { lt: dueSince } }] },
        { OR: [{ backupTriedAt: null }, { backupTriedAt: { lt: new Date(now.getTime() - 0.9 * HOUR) } }] },
      ],
    },
    data: { backupTriedAt: now },
  });
  if (claimed.count === 1) await sendBackup(settings.timezone, now, send);
}
