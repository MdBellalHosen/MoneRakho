import { STALE_CHECK_MINUTES } from "./config";
import { db } from "./db";
import { getSettings } from "./settings";
import type { HealthDto } from "./types";

/** Tells the Home screen whether reminders can really reach the phone. */
export async function getHealth(now = new Date()): Promise<HealthDto> {
  const settings = await getSettings();
  const [run, devices, unread] = await Promise.all([
    db.cronRun.findFirst({ where: { error: null, finishedAt: { not: null } }, orderBy: { startedAt: "desc" } }),
    db.pushDevice.count({ where: { disabledAt: null } }),
    db.reminder.count({ where: { status: "SENT", sentAt: { gt: settings.remindersSeenAt } } }),
  ]);
  return {
    lastCheck: run?.startedAt.toISOString() ?? null,
    stale: !run || now.getTime() - run.startedAt.getTime() > STALE_CHECK_MINUTES * 60_000,
    devices,
    unread,
  };
}
