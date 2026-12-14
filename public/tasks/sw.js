// Keeps the Tasks app files so the app opens without a connection.
// The page itself: network first, the saved copy when offline.
// Built files (/_astro/, names change with each build) and fonts: saved copy first.
// Data requests to the database are never touched here.

const CACHE = 'tasks-v1';
const PAGE = '/tasks/';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll([PAGE, '/tasks/manifest.webmanifest', '/tasks/icon-192.png'])).catch(() => {}),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('tasks-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// The page sends the files its first visit loaded, before this worker was in charge.
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'cache' || !Array.isArray(data.urls)) return;
  event.waitUntil(
    caches.open(CACHE).then((c) =>
      Promise.all(
        data.urls
          .filter((u) => typeof u === 'string' && isKept(new URL(u)))
          .map((u) => c.match(u).then((hit) => hit || c.add(u).catch(() => {}))),
      ),
    ),
  );
});

function isKept(url) {
  if (url.origin === self.location.origin) return url.pathname.startsWith('/_astro/') || url.pathname.startsWith('/tasks/');
  return url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
}

function savedFirst(request) {
  return caches.match(request).then(
    (hit) =>
      hit ||
      fetch(request).then((res) => {
        if (res.ok || res.type === 'opaque') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(request, copy));
        }
        return res;
      }),
  );
}

function networkFirst(request, key) {
  return fetch(request)
    .then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(key || request, copy));
      }
      return res;
    })
    .catch(() => caches.match(key || request).then((hit) => hit || Response.error()));
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!isKept(url)) return;
  if (request.mode === 'navigate') {
    // Any address under /tasks/ (with #today, #projects, ?query) is the same page.
    event.respondWith(networkFirst(request, PAGE));
  } else if (url.origin !== self.location.origin || url.pathname.startsWith('/_astro/')) {
    event.respondWith(savedFirst(request));
  } else {
    event.respondWith(networkFirst(request));
  }
});
