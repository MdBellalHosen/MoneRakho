/* Service worker: shows notifications, and keeps opened pages readable offline. */
const VERSION = "v1";
const STATIC = `static-${VERSION}`;
const DATA = `data-${VERSION}`;
const DEV = new URL(self.location.href).searchParams.has("dev");
const PAGES = ["/", "/calendar", "/notes", "/chat", "/settings"];
const READABLE_API = /^\/api\/(home|events|notes|settings|reminders)(\/|$)/;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = [STATIC, DATA];
      for (const name of await caches.keys()) if (!keep.includes(name)) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

// ───────────── Notifications ─────────────

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const n = data.notification || {};
  const badge = Number(n.app_badge) || 0;
  event.waitUntil(
    Promise.all([
      // iPhone cancels the subscription if a push shows nothing, so always show something.
      self.registration.showNotification(n.title || "MoneRakho", {
        body: n.body || "Open the app to see your reminder.",
        icon: "/icons/icon-192.png",
        badge: "/icons/badge-96.png",
        data: { url: n.navigate || "/" },
      }),
      badge && self.navigator.setAppBadge ? self.navigator.setAppBadge(badge).catch(() => {}) : null,
    ]),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin);
  // Only ever open a page of this app.
  const url = new URL(target.pathname + target.search + target.hash, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        try {
          await client.focus();
          await client.navigate(url);
          return;
        } catch {
          // Try the next window, or open a new one.
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});

// ───────────── Offline reading ─────────────

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (DEV || request.method !== "GET" || url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(request));
  } else if (READABLE_API.test(url.pathname) || request.mode === "navigate" || request.headers.get("rsc") === "1") {
    if (url.pathname === "/login") return;
    event.respondWith(networkFirst(request));
  }
});

async function cacheFirst(request) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) (await caches.open(STATIC)).put(request, response.clone());
  return response;
}

async function networkFirst(request) {
  const cache = await caches.open(DATA);
  try {
    const response = await fetch(request);
    // Never store the login page in place of a real page.
    if (response.ok && !response.redirected) cache.put(request, response.clone());
    return response;
  } catch (error) {
    const hit = await cache.match(request, { ignoreVary: true });
    if (hit) return hit;
    if (request.mode === "navigate") {
      const home = await cache.match("/", { ignoreVary: true });
      if (home) return home;
    }
    throw error;
  }
}

self.addEventListener("message", (event) => {
  if (event.data === "warm" && !DEV) {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(DATA);
        for (const page of PAGES) {
          const response = await fetch(page, { credentials: "same-origin" }).catch(() => null);
          if (response?.ok && !response.redirected) await cache.put(page, response);
        }
      })(),
    );
  }
  // Log out: remove everything private from this device.
  if (event.data === "clear") event.waitUntil(caches.delete(DATA));
});
