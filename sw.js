// Makes the second visit quick and lets the game run offline: our own files
// come from the network when there is one and from the cache when there isn't; the
// vision code and models (about 29 MB) have fixed versions in their addresses, so
// they are fetched once and kept.

const OWN = 'shadow-wall-v2';
const MODELS = 'shadow-wall-models-v1';
const FIXED = /^https:\/\/(cdn\.jsdelivr\.net\/npm\/@mediapipe\/|storage\.googleapis\.com\/mediapipe-models\/)/;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== OWN && k !== MODELS).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
));

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  if (FIXED.test(request.url)) {
    e.respondWith(caches.open(MODELS).then(async (c) => {
      const hit = await c.match(request.url);
      if (hit) return hit;
      const res = await fetch(request);
      if (res.ok) c.put(request.url, res.clone());
      return res;
    }));
    return;
  }
  if (new URL(request.url).origin !== self.location.origin) return;
  // Network first with the cache as a safety net: a new version shows at once.
  e.respondWith(caches.open(OWN).then(async (c) => {
    const key = request.url.split('?')[0];
    try {
      // 'no-cache' asks the server every time: without it the browser's own copy can be
      // ten minutes old, and old and new files get mixed right after an update.
      const res = await fetch(request, { cache: 'no-cache' });
      if (res.ok) c.put(key, res.clone());
      return res;
    } catch (err) {
      const hit = await c.match(key);
      if (hit) return hit;
      throw err;
    }
  }));
});
