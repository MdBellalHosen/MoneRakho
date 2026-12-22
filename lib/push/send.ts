import { sendNotification } from "web-push";
import { db } from "../db";

export interface PushContent {
  title: string;
  body: string;
  /** Page to open, for example "/events/abc" */
  path: string;
  badge?: number;
}

export interface PushResult {
  accepted: number;
  devices: number;
  error?: string;
}

const TRIES = 3;

export const pushConfigured = () =>
  Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);

export const appUrl = () =>
  (process.env.NEXT_PUBLIC_APP_URL || process.env.BETTER_AUTH_URL || "http://localhost:3000").replace(/\/$/, "");

/**
 * Declarative Web Push format. iOS 18.4 and newer can show it without a service worker,
 * and public/sw.js reads the same format everywhere else.
 */
export function buildPayload(content: PushContent) {
  return JSON.stringify({
    web_push: 8030,
    notification: {
      title: content.title,
      body: content.body,
      navigate: `${appUrl()}${content.path}`,
      ...(content.badge ? { app_badge: String(content.badge) } : {}),
    },
  });
}

export async function sendPushToAll(content: PushContent, ttlSeconds: number): Promise<PushResult> {
  const devices = await db.pushDevice.findMany({ where: { disabledAt: null } });
  if (devices.length === 0) return { accepted: 0, devices: 0, error: "No device has notifications on" };
  if (!pushConfigured()) return { accepted: 0, devices: devices.length, error: "VAPID keys are missing" };

  const payload = buildPayload(content);
  const results = await Promise.all(devices.map((device) => sendToDevice(device, payload, ttlSeconds)));
  return {
    accepted: results.filter((r) => r === null).length,
    devices: devices.length,
    error: results.find((r) => r !== null) ?? undefined,
  };
}

/** Returns null when the push service accepted the message, or the reason it did not. */
async function sendToDevice(
  device: { id: string; endpoint: string; p256dh: string; auth: string }, payload: string, ttlSeconds: number,
): Promise<string | null> {
  let reason = "Unknown error";
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    try {
      await sendNotification(
        { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
        payload,
        {
          TTL: Math.max(60, Math.round(ttlSeconds)),
          urgency: "high",
          contentEncoding: "aes128gcm",
          timeout: 8000,
          vapidDetails: {
            subject: process.env.VAPID_SUBJECT!,
            publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
            privateKey: process.env.VAPID_PRIVATE_KEY!,
          },
        },
      );
      await db.pushDevice.update({ where: { id: device.id }, data: { lastSuccessAt: new Date() } });
      return null;
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      reason = status ? `Push service answered ${status}` : (error as Error).message;
      if (status === 404 || status === 410) {
        // The subscription no longer exists on the phone.
        await db.pushDevice.updateMany({ where: { id: device.id }, data: { disabledAt: new Date() } });
        return reason;
      }
      // Other 4xx answers will not change by trying again, except "too many requests".
      if (status && status >= 400 && status < 500 && status !== 429) return reason;
      if (attempt < TRIES) await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }
  return reason;
}
