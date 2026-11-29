const CACHE = 'ghost-reader-v3';
// Paths relative to where the worker lives, so it works at the site root and under /ghost-pdf-reader/.
const SCOPE = new URL('./', self.location.href).pathname;
const CORE = ['./', './manifest.webmanifest', './ghost.svg', './icon.jpg'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

function saveCopy(event, request, response) {
  if (response.ok) {
    const copy = response.clone();
    event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
  }
  return response;
}

// Network first for every GET: a new deployment reaches users at once; the cache is only the offline fallback.
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith(`${SCOPE}api/`) || url.pathname.startsWith('/api/')) return;
  event.respondWith(fetch(request).then((response) => saveCopy(event, request, response)).catch(async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    if (request.mode === 'navigate') return (await caches.match(SCOPE)) || Response.error();
    return Response.error();
  }));
});
