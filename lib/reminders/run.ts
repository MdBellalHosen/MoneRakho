import { hasRecentBackup, sendWeeklyBackup } from "../weekly-backup";
import { addDays, displayTime, localNow, parts, shortDate, startOfWeek, toInstant, weekday } from "../dates";
import { db } from "../db";
import { emailConfigured, sendEmail } from "../email/send";
import { sendPushToAll } from "../push/send";
import { isOccurrence, occurrencesBetween } from "../recurrence";
import { clockFrom, getSettings, type AppSettings } from "../settings";
import { buildMessage, buildNotDoneMessage, lastCall, usefulUntil } from "./rules";
import { extendRepeatingEvents } from "./sync";

const DAY_SECONDS = 86_400;
const STUCK_MINUTES = 10;
const BATCH = 50;

/** Replaced in tests, so no real notification or email is sent. */
export interface Senders {
  push: typeof sendPushToAll;
  email: typeof sendEmail;
}
const realSenders: Senders = { push: sendPushToAll, email: sendEmail };

export interface RunResult {
  due: number;
  sent: number;
  failed: number;
  skipped: number;
}

/**
 * Sends everything that is due. Both schedulers call this, sometimes at the same moment,
 * so it must be safe to run twice in parallel.
 */
export async function runReminders(source: string, now = new Date(), senders = realSenders): Promise<RunResult> {
  const run = await db.cronRun.create({ data: { source, startedAt: now } });
  const result: RunResult = { due: 0, sent: 0, failed: 0, skipped: 0 };
  let error: string | null = null;

  try {
    const settings = await getSettings();
    await releaseStuck(now);
    // Claim in batches until nothing is due.
    for (let i = 0; i < 4; i++) {
      const ids = await claimDue(now);
      if (ids.length === 0) break;
      result.due += ids.length;
      await deliver(ids, settings, now, senders, result);
      if (ids.length < BATCH) break;
    }
    await extendRepeatingEvents(db, clockFrom(settings), now);
    await sendWeeklySummary(settings, now, senders);
    await sendWeeklyBackup(settings, now, senders.email);
    if (now.getUTCMinutes() < 15) await cleanUp(now);
  } catch (e) {
    error = (e as Error).message;
    throw e;
  } finally {
    await db.cronRun.update({
      where: { id: run.id },
      data: { finishedAt: new Date(), dueCount: result.due, sentCount: result.sent, failedCount: result.failed, error },
    });
  }
  return result;
}

/** If the server died while sending, the row would stay in SENDING forever. */
async function releaseStuck(now: Date) {
  await db.reminder.updateMany({
    where: { status: "SENDING", claimedAt: { lt: new Date(now.getTime() - STUCK_MINUTES * 60_000) } },
    data: { status: "PENDING", claimedAt: null },
  });
}

/**
 * Takes due rows in one statement. SKIP LOCKED means a second scheduler running at the
 * same moment gets different rows, never the same one. This is what prevents duplicates.
 */
async function claimDue(now: Date): Promise<string[]> {
  const rows = await db.$queryRaw<{ id: string }[]>`
    UPDATE "Reminder" SET "status" = 'SENDING'::"ReminderStatus", "claimedAt" = ${now}
    WHERE "id" IN (
      SELECT "id" FROM "Reminder"
      WHERE "status" = 'PENDING'::"ReminderStatus" AND "remindAt" <= ${now}
        AND ("claimedAt" IS NULL OR "claimedAt" < ${now}) -- not twice in the same run
      ORDER BY "remindAt" LIMIT ${BATCH}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING "id"`;
  return rows.map((r) => r.id);
}

async function deliver(ids: string[], settings: AppSettings, now: Date, senders: Senders, result: RunResult) {
  const tz = settings.timezone;
  const reminders = await db.reminder.findMany({
    where: { id: { in: ids } },
    include: { event: { include: { exceptions: true, done: true } } },
    orderBy: { remindAt: "desc" },
  });

  const seen = new Set<string>();
  for (const reminder of reminders) {
    const event = { ...reminder.event, exceptions: reminder.event.exceptions.map((e) => e.occurrenceDate) };
    const date = reminder.occurrenceDate;
    // A follow-up counts for its own day. A snoozed one may still come after the date.
    const until = reminder.followUp
      ? toInstant(addDays(date, reminder.followUp + 1), "00:00", tz)
      : reminder.isSnooze ? lastCall(event, date, tz) : usefulUntil(event, date, tz);

    const skip = async (reason: string) => {
      result.skipped++;
      await db.reminder.update({ where: { id: reminder.id }, data: { status: "SKIPPED", lastError: reason } });
    };

    if (event.deletedAt || !isOccurrence(event, date)) {
      await skip("The event was deleted or moved");
      continue;
    }
    if (event.done.some((d) => d.occurrenceDate === date)) {
      await skip("It was already done");
      continue;
    }
    if (until <= now) {
      // It was tried before and never got through, or the server was down the whole time.
      if (reminder.attempts > 0) {
        result.failed++;
        await db.reminder.update({ where: { id: reminder.id }, data: { status: "FAILED" } });
      } else await skip("The event had already passed");
      continue;
    }
    // After a long outage "2 days before" and "1 day before" can be due together. One is enough.
    const key = `${event.id}@${date}`;
    if (seen.has(key)) {
      await skip("A newer reminder for this event was sent instead");
      continue;
    }
    seen.add(key);

    const message = usefulUntil(event, date, tz) <= now ? buildNotDoneMessage(event, date, tz, now) : buildMessage(event, date, tz, now);
    const path = `/events/${event.id}?date=${date}`;
    const unread = await db.reminder.count({ where: { status: "SENT", sentAt: { gt: settings.remindersSeenAt } } });
    const ttl = Math.min(DAY_SECONDS, (until.getTime() - now.getTime()) / 1000);

    const push = await senders.push({ ...message, path, badge: unread + 1 }, ttl);
    const wantEmail = settings.emailMode === "ALWAYS" || push.accepted === 0;
    const emailError = wantEmail
      ? await senders.email({
          subject: message.title,
          lines: [message.body, ...(event.description ? [event.description] : [])],
          path,
          button: "Open event",
          key: `reminder-${reminder.id}`,
        })
      : null;

    const via = [push.accepted > 0 && "push", wantEmail && !emailError && "email"].filter(Boolean).join("+");
    const problems = [push.accepted === 0 && push.error, wantEmail && emailError].filter(Boolean).join(". ") || null;

    if (via) result.sent++;
    else result.failed++;
    await db.reminder.update({
      where: { id: reminder.id },
      data: via
        ? { status: "SENT", sentAt: now, sentVia: via, lastError: problems }
        : { status: "PENDING", attempts: { increment: 1 }, lastError: problems },
    });
  }
}

/**
 * Sunday from 9:00 AM. It also proves every week that notifications still work,
 * so it is sent even when the week is empty.
 */
async function sendWeeklySummary(settings: AppSettings, now: Date, senders: Senders) {
  const today = localNow(now, settings.timezone).date;
  if (weekday(today) !== 0 || now < toInstant(today, "09:00", settings.timezone)) return;

  const devices = await db.pushDevice.count({ where: { disabledAt: null } });
  if (devices === 0 && !emailConfigured() && senders === realSenders) return;

  const weekStart = startOfWeek(today, 0);
  // The primary key lets only one run create this row.
  const claimed = await db.weeklySummary.createMany({ data: [{ weekStart }], skipDuplicates: true });
  if (claimed.count === 0) return;

  const end = addDays(today, 6);
  const events = await db.event.findMany({ where: { deletedAt: null, startDate: { lte: end } }, include: { exceptions: true, done: true } });
  const items = events
    .flatMap((e) =>
      occurrencesBetween({ ...e, exceptions: [...e.exceptions, ...e.done].map((x) => x.occurrenceDate) }, today, end).map((date) => ({ date, e })),
    )
    .sort((a, b) => (a.date + (a.e.startTime ?? "")).localeCompare(b.date + (b.e.startTime ?? "")));

  const count = items.length;
  const title = count === 0 ? "No events this week" : `${count} ${count === 1 ? "event" : "events"} this week`;
  const lines = items.map(({ date, e }) => `${shortDate(date)}${e.startTime ? `, ${displayTime(e.startTime)}` : ""}: ${e.title}`);
  const body = count === 0 ? "Your notifications are working." : lines.slice(0, 3).join("\n") + (count > 3 ? `\nand ${count - 3} more` : "");

  // Without a weekly copy by email nothing is backed up, so ask for one on the first Sunday of the month.
  const backup = parts(today).day <= 7 && !hasRecentBackup(settings, now) ? ["Monthly backup: open Settings, Your data, and download a copy."] : [];

  const push = await senders.push({ title, body: [body, ...backup].join("\n"), path: backup.length ? "/settings#data" : "/" }, DAY_SECONDS / 2);
  const emailError =
    settings.emailMode === "ALWAYS" || push.accepted === 0
      ? await senders.email({ subject: title, lines: [...(count ? lines : [body]), ...backup], path: "/", button: "Open MoneRakho", key: `week-${weekStart}` })
      : "not needed";
  // Nothing got through: remove the row so the next check tries again.
  if (push.accepted === 0 && emailError) await db.weeklySummary.delete({ where: { weekStart } });
}

async function cleanUp(now: Date) {
  const ago = (days: number) => new Date(now.getTime() - days * DAY_SECONDS * 1000);
  await db.cronRun.deleteMany({ where: { startedAt: { lt: ago(14) } } });
  await db.chatMessage.deleteMany({ where: { createdAt: { lt: ago(30) } } });
  await db.event.deleteMany({ where: { deletedAt: { lt: ago(30) } } });
  await db.note.deleteMany({ where: { deletedAt: { lt: ago(30) } } });
  await db.reminder.deleteMany({ where: { status: { in: ["SENT", "SKIPPED", "FAILED"] }, remindAt: { lt: ago(180) } } });
}
