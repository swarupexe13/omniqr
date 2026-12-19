// OmniQR service worker: offline support for the app shell.
//
// Strategy: stale-while-revalidate for same-origin GET requests. The app
// shell ("/") is precached on install; everything else (hashed assets,
// fonts) is cached on first use and refreshed in the background. Only
// same-origin GETs are touched — the app has no API calls, and nothing is
// ever sent to a server.

const CACHE_NAME = 'omniqr-cache-v2';
const PRECACHE_URLS = ['/', '/unlock.html'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic') {
            const copy = response.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)));
          }
          return response;
        })
        .catch(() => cached);
      return cached ?? network;
    }),
  );
});
