import { z } from "zod";
import { db } from "@/lib/db";
import { pushSubscription } from "@/lib/schemas";
import { withAuth } from "@/lib/session";
import type { DeviceDto } from "@/lib/types";

export const GET = withAuth(async () => {
  const devices = await db.pushDevice.findMany({ orderBy: { createdAt: "desc" } });
  return devices.map(
    (d): DeviceDto => ({ id: d.id, name: d.deviceName, endpoint: d.endpoint, active: !d.disabledAt, createdAt: d.createdAt.toISOString() }),
  );
});

/** Called when notifications are turned on, and again at every app start to repair the subscription. */
export const POST = withAuth(async (request) => {
  const { endpoint, keys, deviceName } = pushSubscription.parse(await request.json());
  const data = { p256dh: keys.p256dh, auth: keys.auth, deviceName, disabledAt: null };
  await db.pushDevice.upsert({ where: { endpoint }, update: data, create: { endpoint, ...data } });
});

export const DELETE = withAuth(async (request) => {
  const { endpoint } = z.object({ endpoint: z.string() }).parse(await request.json());
  await db.pushDevice.deleteMany({ where: { endpoint } });
});
