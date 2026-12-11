import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst, NetworkOnly } from 'workbox-strategies';

interface PrecacheEntryLike {
  url: string;
  revision: string | null;
}

interface SwWindowClient {
  url: string;
  focused?: boolean;
  focus?: () => Promise<SwWindowClient>;
  navigate?: (url: string) => Promise<SwWindowClient | null>;
  postMessage?: (message: unknown) => void;
}

interface SwRegistrationLike {
  showNotification: (
    title: string,
    options?: {
      body?: string;
      icon?: string;
      badge?: string;
      tag?: string;
      renotify?: boolean;
      data?: Record<string, unknown>;
    }
  ) => Promise<void>;
}

interface SwGlobalScope {
  __WB_MANIFEST: PrecacheEntryLike[];
  registration: SwRegistrationLike;
  clients: {
    matchAll: (opts?: { type?: string; includeUncontrolled?: boolean }) => Promise<SwWindowClient[]>;
    openWindow: (url: string) => Promise<SwWindowClient | null>;
  };
  location: { origin: string };
  skipWaiting: () => Promise<void>;
  addEventListener: (type: string, listener: (event: unknown) => void) => void;
}

const sw = self as unknown as SwGlobalScope;

// Clean stale caches and activate updated versions immediately across installed PWAs and browser tabs
cleanupOutdatedCaches();
// @ts-expect-error Workbox injects precache entries at self.__WB_MANIFEST during build
const precacheManifest = (self.__WB_MANIFEST || []) as PrecacheEntryLike[];
precacheAndRoute(precacheManifest);
clientsClaim();

sw.addEventListener('install', (evt) => {
  const e = evt as { waitUntil?: (p: Promise<unknown>) => void };
  e.waitUntil?.(sw.skipWaiting());
});

sw.addEventListener('activate', (evt) => {
  const e = evt as { waitUntil?: (p: Promise<unknown>) => void };
  e.waitUntil?.(
    (async () => {
      if (typeof caches !== 'undefined') {
        const names = await caches.keys();
        await Promise.all(
          names
            .filter(
              (name) =>
                !name.startsWith('workbox-precache') &&
                name !== 'api-listings-cache' &&
                name !== 'product-images-cache' &&
                name !== 'google-fonts-cache' &&
                name !== 'app-pages-cache'
            )
            .map((name) => caches.delete(name))
        );
      }
      await sw.skipWaiting();
      const windowClients = await sw.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of windowClients) {
        try {
          client.postMessage?.({ type: 'ECOM_SW_ACTIVATED', ts: Date.now() });
        } catch {
          // Ignore individual client postMessage errors
        }
      }
    })()
  );
});

sw.addEventListener('message', (evt) => {
  const msg = evt as { data?: { type?: string } };
  if (msg.data?.type === 'SKIP_WAITING') {
    void sw.skipWaiting();
  }
});

// Version checks always bypass Service Worker caches so older versions detect updates immediately
registerRoute(
  ({ url }) => url.pathname === '/api/version' || url.pathname === '/version.json',
  new NetworkOnly()
);

// SPA navigations always check network first so both installed and browser sessions get fresh HTML
registerRoute(
  ({ request, url }) =>
    request.mode === 'navigate' &&
    !url.pathname.startsWith('/api/') &&
    !url.pathname.startsWith('/uploads/') &&
    !url.pathname.startsWith('/__/'),
  new NetworkFirst({
    cacheName: 'app-pages-cache',
    networkTimeoutSeconds: 4,
    plugins: [new CacheableResponsePlugin({ statuses: [0, 200] })],
  })
);

registerRoute(
  ({ url }) => url.pathname.startsWith('/api/listings'),
  new NetworkFirst({
    cacheName: 'api-listings-cache',
    networkTimeoutSeconds: 6,
    plugins: [
      new ExpirationPlugin({ maxEntries: 50, maxAgeSeconds: 60 * 60 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  })
);

registerRoute(
  ({ url }) =>
    /^\/src\/assets\/images\/.*\.(?:png|jpg|jpeg|webp)$/i.test(url.pathname) ||
    /^\/uploads\/.*\.(?:png|jpg|jpeg|webp)$/i.test(url.pathname),
  new CacheFirst({
    cacheName: 'product-images-cache',
    plugins: [
      new ExpirationPlugin({ maxEntries: 160, maxAgeSeconds: 30 * 24 * 60 * 60 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  })
);

registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new ExpirationPlugin({ maxEntries: 12, maxAgeSeconds: 365 * 24 * 60 * 60 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  })
);

// Web Push Notification handler
sw.addEventListener('push', (evt) => {
  const pushEvt = evt as {
    data?: { json?: () => unknown; text?: () => string };
    waitUntil?: (p: Promise<unknown>) => void;
  };

  let payload: {
    title?: string;
    body?: string;
    url?: string;
    tag?: string;
    icon?: string;
    badge?: string;
  } = {};

  try {
    if (pushEvt.data?.json) {
      payload = (pushEvt.data.json() || {}) as typeof payload;
    } else if (pushEvt.data?.text) {
      payload = { body: pushEvt.data.text() };
    }
  } catch {
    payload = {
      title: 'ecom Marketplace Update',
      body: pushEvt.data?.text?.() || 'You have a new update on ecom.',
    };
  }

  const title = payload.title || 'ecom Marketplace';
  const options = {
    body: payload.body || 'Open ecom to see the latest activity.',
    icon: payload.icon || '/pwa-192x192.png',
    badge: payload.badge || '/pwa-192x192.png',
    tag: payload.tag || 'ecom-notification',
    renotify: true,
    data: {
      url: payload.url || '/',
    },
  };

  pushEvt.waitUntil?.(sw.registration.showNotification(title, options));
});

// Notification click handler: focus an open window or open the target URL
sw.addEventListener('notificationclick', (evt) => {
  const clickEvt = evt as {
    notification: {
      close: () => void;
      data?: { url?: string };
    };
    waitUntil?: (p: Promise<unknown>) => void;
  };

  clickEvt.notification.close();
  const relativeTarget = clickEvt.notification.data?.url || '/';
  const fullTarget = new URL(relativeTarget, sw.location.origin).href;

  clickEvt.waitUntil?.(
    (async () => {
      const windowClients = await sw.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of windowClients) {
        if (client.url.startsWith(sw.location.origin)) {
          await client.focus?.();
          if (client.url !== fullTarget) {
            await client.navigate?.(fullTarget);
          }
          return;
        }
      }
      await sw.clients.openWindow(fullTarget);
    })()
  );
});
