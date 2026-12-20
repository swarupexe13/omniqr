// The build inserts an immutable release ID and each entry's direct JS/CSS dependencies.
const CACHE_NAME = 'omniqr-cache-__RELEASE__';
const ROUTES = /* ROUTE_ASSETS */ {};
const STATIC = [
  '/theme-init.js',
  '/favicon.svg',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

function route(path) {
  return path === '/index.html' ? '/' : path;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      // Only warm the pages in use. Visiting Cards must not download the whole studio.
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const pages = new Set(
        windows
          .map((client) => route(new URL(client.url).pathname))
          .filter((path) => Object.hasOwn(ROUTES, path)),
      );
      if (pages.has('/')) pages.add('/unlock.html');
      const files = new Set(['/favicon.svg', '/manifest.webmanifest']);
      for (const page of pages) {
        files.add(page);
        for (const asset of ROUTES[page]) files.add(asset);
      }
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(
        [...files].map(
          (path) =>
            new Request(path, { cache: path.startsWith('/assets/') ? 'force-cache' : 'reload' }),
        ),
      );
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('omniqr-cache-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

async function respond(request, path, isPage) {
  let cache;
  let cached;
  try {
    cache = await caches.open(CACHE_NAME);
    cached = await cache.match(path);
  } catch {
    /* Storage may be unavailable. */
  }
  if (cached && !isPage) return cached;
  let response;
  try {
    response = await fetch(request);
  } catch {
    return cached ?? Response.error();
  }
  if (response.status >= 500 && cached) return cached;
  if (cache && response.ok && response.type === 'basic' && !response.redirected) {
    try {
      await cache.put(path, response.clone());
    } catch {
      /* Quota errors must not block the network response. */
    }
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.search) return;
  const path = route(url.pathname);
  const isPage = Object.hasOwn(ROUTES, path);
  if (!isPage && !STATIC.includes(path) && !path.startsWith('/assets/')) return;
  event.respondWith(respond(request, path, isPage));
});
