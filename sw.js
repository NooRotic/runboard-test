// THROWAWAY test page service worker. Keeps the page for no-signal use,
// posts notifications, and answers "Ask" replies from the watch.
importScripts('dogs.js');

const CACHE = 'rbtest-v1';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'dogs.js', 'manifest.webmanifest',
  'icon-192.png', 'icon-512.png', 'icon-maskable.png', 'badge-96.png'];
const TAG = 'runboard';
const ASK = [{ action: 'ask', type: 'text', title: 'Ask', placeholder: 'Dog name' }];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// One fixed tag, renotify on, never silent: each new answer buzzes the watch again.
const show = (title, body) => self.registration.showNotification(title, {
  body, tag: TAG, renotify: true, icon: 'icon-192.png', badge: 'badge-96.png', actions: ASK, timestamp: Date.now(),
});
const tell = async (msg) =>
  (await self.clients.matchAll({ includeUncontrolled: true })).forEach((c) => c.postMessage(msg));
const stamp = () => new Date().toISOString();

// The page asks for a notification, now or after a delay (so the phone can be locked first).
self.addEventListener('message', (e) => {
  const m = e.data || {};
  if (m.type !== 'notify') return;
  e.waitUntil((async () => {
    await sleep(Math.min(m.delay || 0, 30000));
    await show(m.title, m.body);
    await RB.add({ t: stamp(), kind: 'sent', title: m.title, delay: m.delay || 0 });
    await tell({ type: 'log' });
  })());
});

self.addEventListener('notificationclick', (e) => {
  if (e.action === 'ask') {
    const t0 = Date.now();
    const said = e.reply || '';
    e.waitUntil((async () => {
      const st = (await RB.get('kv', 'state')) || RB.freshState(RB.localDay());
      const a = RB.answerFor(said, st);
      await show(a.title, a.body);
      await RB.add({ t: stamp(), kind: 'ask', said, answer: a.title, ms: Date.now() - t0 });
      await tell({ type: 'log' });
    })());
    return;
  }
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then((cs) => (cs.length ? cs[0].focus() : self.clients.openWindow('./'))));
});
