"use client";

import { request } from "./api";

export type PushState = "unsupported" | "needs-install" | "off" | "blocked" | "on";

const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const isInstalled = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export async function getPushState(): Promise<PushState> {
  // On iPhone, notifications exist only inside the app on the Home Screen.
  if (isApple() && !isInstalled()) return "needs-install";
  if (!supported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted") return "off";
  const subscription = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  return subscription ? "on" : "off";
}

function deviceName() {
  const ua = navigator.userAgent;
  const device = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) || isApple() ? "iPad" : /Android/.test(ua) ? "Android phone"
    : /Windows/.test(ua) ? "Windows computer" : /Mac/.test(ua) ? "Mac" : "Computer";
  return isInstalled() ? `${device}, installed app` : `${device}, browser`;
}

function keyBytes() {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
  const base64 = (key + "=".repeat((4 - (key.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => {
  if (!a) return true;
  const bytes = new Uint8Array(a);
  return bytes.length === b.length && bytes.every((v, i) => v === b[i]);
};

async function subscribe() {
  const registration = await navigator.serviceWorker.ready;
  const key = keyBytes();
  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !sameKey(subscription.options.applicationServerKey, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const { endpoint, keys } = subscription.toJSON();
  await request("/api/push/subscribe", "POST", { endpoint, keys, deviceName: deviceName() });
}

/** Must be called from a tap. iPhone ignores the question otherwise. */
export async function turnOnPush(): Promise<PushState> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "off";
  await subscribe();
  return "on";
}

export async function turnOffPush() {
  const subscription = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  if (!subscription) return;
  await request("/api/push/subscribe", "DELETE", { endpoint: subscription.endpoint });
  await subscription.unsubscribe();
}

/**
 * Runs each time the app opens. iPhone can drop or replace a subscription without telling
 * anyone, so send the current one to the server again.
 */
export async function repairPush() {
  if (!supported() || Notification.permission !== "granted") return;
  await subscribe().catch(() => {
    // Needs a tap on some versions. Home then shows that notifications are off.
  });
}

export async function currentEndpoint(): Promise<string | null> {
  if (!supported()) return null;
  return (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.endpoint ?? null;
}
