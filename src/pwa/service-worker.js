/* global self, caches, fetch, Request, URL */
// The build script replaces these two literals with content-hashed shell metadata.
const CACHE_PREFIX = 'little-care-shell-';
const CACHE_NAME = '__LITTLE_CARE_CACHE__';
const SHELL_FILES = '__LITTLE_CARE_FILES__';
const TEST_NOTIFICATION_TAG = 'little-care-local-test';

self.addEventListener('install', (event) => {
  // Do not skip waiting: a running page and its hashed assets stay on the same version.
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_FILES.map((file) => new Request(file, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const isHomeNavigation = request.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html');
  // Never cache API data, user requests, notification payloads or arbitrary routes.
  const shellPath = isHomeNavigation ? '/index.html' : SHELL_FILES.includes(url.pathname) ? url.pathname : null;
  if (!shellPath) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    return (await cache.match(shellPath)) ?? fetch(request);
  })());
});

self.addEventListener('push', (event) => {
  // Raw push is never displayed. The cloud bundle below handles FCM payloads and device consent.
  event.waitUntil(Promise.resolve());
});

self.addEventListener('notificationclick', (event) => {
  // The only OS notification this phase creates is the explicit local test.
  if (event.notification.tag !== TEST_NOTIFICATION_TAG) return;
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const home = windows.find((client) => {
      const url = new URL(client.url);
      return url.origin === self.location.origin && (url.pathname === '/' || url.pathname === '/index.html');
    });
    if (home) await home.focus();
    else await self.clients.openWindow('/');
  })());
});

// Imported synchronously into this single worker, after our local-test click handler.
// The cloud build generates a content-hashed same-origin Firebase SDK bundle.
const FCM_WORKER = '__LITTLE_CARE_FCM_WORKER__';
if (typeof FCM_WORKER === 'string' && FCM_WORKER.startsWith('/assets/')) self.importScripts(FCM_WORKER);


