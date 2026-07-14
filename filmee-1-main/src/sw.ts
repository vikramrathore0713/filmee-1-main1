/// <reference lib="webworker" />

import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst } from 'workbox-strategies';

declare let self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ revision?: string; url: string }>;
};

const PUBLIC_API_CACHE = 'filmee-public-api-v1';
const TMDB_MEDIA_CACHE = 'filmee-tmdb-media-v1';
const DAY_IN_SECONDS = 24 * 60 * 60;
const MONTH_IN_SECONDS = 30 * DAY_IN_SECONDS;

// Vite injects the hashed application shell and explicitly included public
// assets here at build time. A new worker waits until the UI asks it to apply.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
clientsClaim();

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  }
});

// Client-side routes all share the precached shell. API requests are excluded
// so an unavailable endpoint can never be mistaken for index.html.
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), {
    denylist: [/^\/api\//],
  }),
);

const isPublicApiRequest = ({ request, url }: { request: Request; url: URL }) => {
  if (request.method !== 'GET') return false;

  if (url.origin === self.location.origin) {
    return (
      url.pathname === '/api/tmdb' ||
      url.pathname.startsWith('/api/tmdb/') ||
      url.pathname === '/api/news' ||
      url.pathname.startsWith('/api/news/')
    );
  }

  return url.origin === 'https://api.themoviedb.org';
};

registerRoute(
  isPublicApiRequest,
  new NetworkFirst({
    cacheName: PUBLIC_API_CACHE,
    networkTimeoutSeconds: 4,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxAgeSeconds: DAY_IN_SECONDS,
        maxEntries: 80,
        purgeOnQuotaError: true,
      }),
    ],
  }),
  'GET',
);

// Only TMDB's public artwork is cached. Firebase Auth, Firestore transports,
// user uploads, notifications, and every non-GET request remain untouched.
registerRoute(
  ({ request, url }) =>
    request.method === 'GET' &&
    request.destination === 'image' &&
    url.origin === 'https://image.tmdb.org',
  new CacheFirst({
    cacheName: TMDB_MEDIA_CACHE,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxAgeSeconds: MONTH_IN_SECONDS,
        maxEntries: 240,
        purgeOnQuotaError: true,
      }),
    ],
  }),
  'GET',
);

export {};
