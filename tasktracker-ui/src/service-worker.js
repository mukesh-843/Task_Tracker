/* eslint-disable no-restricted-globals */
// Workbox-powered service worker for offline caching and faster reloads.

import { clientsClaim } from 'workbox-core';
import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching';
import { registerRoute, NavigationRoute } from 'workbox-routing';
import { StaleWhileRevalidate, NetworkFirst, CacheFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';

self.skipWaiting();
clientsClaim();

// Precache build assets injected by Workbox.
precacheAndRoute(self.__WB_MANIFEST || []);
cleanupOutdatedCaches();

// App shell-style navigation fallback for SPA routes.
const appShellHandler = createHandlerBoundToURL(process.env.PUBLIC_URL + '/index.html');
registerRoute(new NavigationRoute(appShellHandler, { denylist: [/^\/api\//, /^\/auth\//, /^\/tasks\//] }));

// Scripts, styles, and fonts: stale-while-revalidate keeps them fresh without blocking.
registerRoute(
  ({ request }) => ['style', 'script', 'worker', 'font'].includes(request.destination),
  new StaleWhileRevalidate({ cacheName: 'static-resources' })
);

// Images and icons: cache-first with expiration to reduce bandwidth.
registerRoute(
  ({ request }) => request.destination === 'image',
  new CacheFirst({
    cacheName: 'images',
    plugins: [
      new ExpirationPlugin({ maxEntries: 90, maxAgeSeconds: 60 * 60 * 24 * 30 })
    ]
  })
);

// API calls to the same origin: network-first for freshness with a short timeout.
registerRoute(
  ({ url }) => url.origin === self.location.origin && (/^\/tasks/.test(url.pathname) || /^\/auth/.test(url.pathname) || /^\/api\//.test(url.pathname)),
  new NetworkFirst({
    cacheName: 'api-cache',
    networkTimeoutSeconds: 5,
    plugins: [new CacheableResponsePlugin({ statuses: [0, 200] })]
  })
);

// Fallback for other GET requests: try network, then cache.
registerRoute(
  ({ request }) => request.method === 'GET',
  new StaleWhileRevalidate({ cacheName: 'misc-cache' })
);
