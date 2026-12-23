import { addDays, localNow, toInstant } from "@/lib/dates";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/http";
import { isOccurrence } from "@/lib/recurrence";
import { lastCall } from "@/lib/reminders/rules";
import { snoozeInput } from "@/lib/schemas";
import { withAuth } from "@/lib/session";
import { getSettings } from "@/lib/settings";

export const POST = withAuth(async (request) => {
  const { eventId, date, option, day, time } = snoozeInput.parse(await request.json());
  const { timezone, defaultReminderTime } = await getSettings();
  const now = new Date();
  const today = localNow(now, timezone).date;

  const event = await db.event.findFirst({ where: { id: eventId, deletedAt: null }, include: { exceptions: true, done: true } });
  if (!event || !isOccurrence({ ...event, exceptions: event.exceptions.map((e) => e.occurrenceDate) }, date))
    throw new ApiError(404, "This event no longer exists");

  if (event.done.some((d) => d.occurrenceDate === date)) throw new ApiError(400, "This event is already done");

  const at = {
    hour: new Date(now.getTime() + 60 * 60_000),
    evening: toInstant(today, "18:00", timezone),
    tomorrow: toInstant(addDays(today, 1), defaultReminderTime, timezone),
    custom: toInstant(day ?? today, time ?? "00:00", timezone),
  }[option];
  if (at <= now) throw new ApiError(400, option === "custom" ? "That time has already passed" : "This evening has already passed");
  if (at >= lastCall(event, date, timezone)) throw new ApiError(400, "That is after the event starts");

  await db.reminder.create({ data: { eventId, occurrenceDate: date, remindAt: at, isSnooze: true } });
  return { at: at.toISOString() };
});
