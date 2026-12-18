/// <reference lib="webworker" />
import {
  NetworkFirst,
  NetworkOnly,
  Serwist,
  StaleWhileRevalidate,
  type PrecacheEntry,
  type SerwistGlobalConfig,
} from 'serwist';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}
declare const self: ServiceWorkerGlobalScope;

const PAGES = 'pantry-pages';

/**
 * Service worker (T079): precaches the app shell, the PIN screen and both catalogues; pages are
 * network-first with an offline copy; API data is never cached except the public catalogues.
 * Locking (or any redirect to the PIN screen) purges cached pages, so no data is served once locked.
 */
const serwist = new Serwist({
  precacheEntries: [
    ...(self.__SW_MANIFEST ?? []),
    { url: '/unlock', revision: null },
    { url: '/api/i18n/de', revision: null },
    { url: '/api/i18n/en', revision: null },
  ],
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: false,
  runtimeCaching: [
    {
      matcher: ({ url }) => url.pathname.startsWith('/api/i18n/'),
      handler: new StaleWhileRevalidate({ cacheName: 'pantry-i18n' }),
    },
    { matcher: ({ url }) => url.pathname.startsWith('/api/'), handler: new NetworkOnly() },
    {
      matcher: ({ request, url }) => request.mode === 'navigate' && url.pathname !== '/unlock',
      handler: new NetworkFirst({
        cacheName: PAGES,
        networkTimeoutSeconds: 4,
        plugins: [
          {
            // A redirect to the PIN screen means this device is locked: drop every cached page.
            cacheWillUpdate: async ({ response }) => {
              if (response.redirected && new URL(response.url).pathname === '/unlock') {
                await caches.delete(PAGES);
                return null;
              }
              return response.status === 200 ? response : null;
            },
          },
        ],
      }),
    },
  ],
  fallbacks: {
    entries: [{ url: '/unlock', matcher: ({ request }) => request.destination === 'document' }],
  },
});

self.addEventListener('message', (event) => {
  if (event.data === 'pantry:purge') event.waitUntil(caches.delete(PAGES));
});

self.addEventListener('push', (event) => {
  const data = (event.data?.json() ?? {}) as { title?: string; body?: string; url?: string };
  event.waitUntil(
    self.registration.showNotification(data.title ?? 'Pantry', {
      body: data.body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: data.url ?? '/brief' },
    }),
  );
});

// Opening the target URL goes through the PIN gate, which shows /unlock?next=… when locked.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data as { url?: string } | undefined)?.url ?? '/brief';
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const existing = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (existing) {
        await existing.focus();
        return existing.navigate(url);
      }
      return self.clients.openWindow(url);
    })(),
  );
});

serwist.addEventListeners();
