import { db } from "@/lib/db";
import { toReminderDto } from "@/lib/events";
import { withAuth } from "@/lib/session";

/** Waiting reminders, and the last ones that were sent, skipped or failed. */
export const GET = withAuth(async () => {
  const event = { deletedAt: null };
  const [upcoming, past] = await Promise.all([
    db.reminder.findMany({ where: { status: "PENDING", event }, include: { event: true }, orderBy: { remindAt: "asc" }, take: 20 }),
    db.reminder.findMany({
      where: { status: { in: ["SENT", "FAILED", "SKIPPED"] }, event },
      include: { event: true },
      orderBy: { remindAt: "desc" },
      take: 50,
    }),
  ]);
  return { upcoming: upcoming.map(toReminderDto), past: past.map(toReminderDto) };
});

/** Marks everything as seen. */
export const POST = withAuth(async () => {
  await db.settings.update({ where: { id: 1 }, data: { remindersSeenAt: new Date() } });
});
