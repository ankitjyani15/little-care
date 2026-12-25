import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { canRequestNotifications, canSendLocalTest, notificationPermission } from '../src/pwa/capabilities.ts';

test('notification capability requires a secure context, service worker and notification support', () => {
  assert.equal(notificationPermission(false, true, true, 'granted'), 'unsupported');
  assert.equal(notificationPermission(true, false, true, 'granted'), 'unsupported');
  assert.equal(notificationPermission(true, true, false, 'granted'), 'unsupported');
  assert.equal(notificationPermission(true, true, true, 'default'), 'default');
  assert.equal(notificationPermission(true, true, true, 'denied'), 'denied');
  assert.equal(notificationPermission(true, true, true, 'granted'), 'granted');
});

test('permission is opt-in, test delivery requires permission and an active worker', () => {
  assert.equal(canRequestNotifications('default', 'ready'), true);
  assert.equal(canRequestNotifications('default', 'development'), false);
  assert.equal(canRequestNotifications('default', 'preparing'), false);
  assert.equal(canRequestNotifications('denied', 'ready'), false);
  assert.equal(canRequestNotifications('granted', 'ready'), false);
  assert.equal(canSendLocalTest('granted', 'ready'), true);
  assert.equal(canSendLocalTest('granted', 'error'), false);
  assert.equal(canSendLocalTest('denied', 'ready'), false);
  assert.equal(canSendLocalTest('default', 'ready'), false);
});

test('manifest uses standalone root scope with valid PNG and maskable icons', () => {
  const manifest = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'));
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.name, 'Little Care');
  assert.ok(manifest.icons.some((icon: { sizes: string; purpose: string }) => icon.sizes === '192x192' && icon.purpose === 'any'));
  assert.ok(manifest.icons.some((icon: { sizes: string; purpose: string }) => icon.sizes === '512x512' && icon.purpose === 'any'));
  assert.ok(manifest.icons.some((icon: { sizes: string; purpose: string }) => icon.sizes === '512x512' && icon.purpose === 'maskable'));
  for (const icon of manifest.icons) {
    const bytes = readFileSync(new URL(`../public${icon.src}`, import.meta.url));
    assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(`${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`, icon.sizes);
  }
});

type WorkerEvent = { waitUntil?: (promise: Promise<unknown>) => void; respondWith?: (promise: Promise<unknown>) => void; [key: string]: unknown };
function fakeWorker() {
  const listeners = new Map<string, (event: WorkerEvent) => void>();
  const installed: string[] = [], deleted: string[] = [], matched: string[] = [], fetched: string[] = [], focused: string[] = [];
  const shell = ['/index.html', '/manifest.webmanifest', '/assets/index-abc.js', '/icons/icon-192.png'];
  const origin = 'https://little-care.example';
  let windows: { url: string; focus: () => Promise<void> }[] = [];
  let claimed = false;
  let displayed = 0;
  const cache = { addAll: async (requests: { url: string }[]) => { installed.push(...requests.map((request) => request.url)); }, match: async (path: string) => { matched.push(path); return shell.includes(path) ? `cached:${path}` : undefined; } };
  const source = readFileSync(new URL('../src/pwa/service-worker.js', import.meta.url), 'utf8').replace("'__LITTLE_CARE_CACHE__'", JSON.stringify('little-care-shell-new')).replace("'__LITTLE_CARE_FILES__'", JSON.stringify(shell));
  runInNewContext(source, {
    self: { location: { origin }, clients: { claim: async () => { claimed = true; }, matchAll: async () => windows, openWindow: async (path: string) => { focused.push(path); } }, registration: { showNotification: async () => { displayed++; } }, addEventListener: (type: string, listener: (event: WorkerEvent) => void) => listeners.set(type, listener) },
    caches: { open: async () => cache, keys: async () => ['little-care-shell-old', 'little-care-shell-new', 'unrelated-cache'], delete: async (name: string) => { deleted.push(name); return true; } },
    fetch: async (request: { url: string }) => { fetched.push(request.url); return 'network'; },
    Request: class { url: string; constructor(path: string) { this.url = path; } }, URL,
  });
  async function fire(type: string, event: WorkerEvent = {}) {
    let pending: Promise<unknown> | undefined;
    listeners.get(type)?.({ ...event, waitUntil: (promise) => { pending = promise; }, respondWith: (promise) => { pending = promise; } });
    return pending ? await pending : undefined;
  }
  const request = (path: string, method = 'GET', mode = 'cors') => ({ request: { url: path.startsWith('http') ? path : `${origin}${path}`, method, mode } });
  return { fire, request, shell, installed, deleted, matched, fetched, focused, claimed: () => claimed, displayed: () => displayed, setWindows: (urls: string[]) => { windows = urls.map((url) => ({ url, focus: async () => { focused.push(url); } })); } };
}

test('worker precaches only shell assets and activation removes only its own obsolete cache', async () => {
  const worker = fakeWorker();
  await worker.fire('install');
  assert.deepEqual(worker.installed, worker.shell);
  await worker.fire('activate');
  assert.deepEqual(worker.deleted, ['little-care-shell-old']);
  assert.equal(worker.claimed(), true);
});

test('worker serves the cached home and known static files without caching private API, mutation or external requests', async () => {
  const worker = fakeWorker();
  assert.equal(await worker.fire('fetch', worker.request('/?utm_source=test', 'GET', 'navigate')), 'cached:/index.html');
  assert.equal(await worker.fire('fetch', worker.request('/assets/index-abc.js')), 'cached:/assets/index-abc.js');
  assert.equal(await worker.fire('fetch', worker.request('/api/medicines')), undefined);
  assert.equal(await worker.fire('fetch', worker.request('/index.html', 'POST')), undefined);
  assert.equal(await worker.fire('fetch', worker.request('https://other.example/index.html')), undefined);
  assert.equal(await worker.fire('fetch', worker.request('/arbitrary', 'GET', 'navigate')), undefined);
  assert.deepEqual(worker.matched, ['/index.html', '/assets/index-abc.js']);
  assert.deepEqual(worker.fetched, []);
});

test('unverified push never displays a notification and test clicks only open the safe home path', async () => {
  const worker = fakeWorker();
  await worker.fire('push', { data: { json: () => ({ title: 'untrusted', url: 'https://external.example' }) } });
  assert.equal(worker.displayed(), 0);
  await worker.fire('notificationclick', { notification: { tag: 'unknown', close: () => { throw new Error('Should not handle'); } } });
  assert.deepEqual(worker.focused, []);
  let closed = false;
  const notification = { tag: 'little-care-local-test', data: { url: 'https://external.example' }, close: () => { closed = true; } };
  await worker.fire('notificationclick', { notification });
  assert.equal(closed, true);
  assert.deepEqual(worker.focused, ['/']);
  worker.setWindows(['https://external.example/', 'https://little-care.example/']);
  await worker.fire('notificationclick', { notification });
  assert.deepEqual(worker.focused, ['/', 'https://little-care.example/']);
});
