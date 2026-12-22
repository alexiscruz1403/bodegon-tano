/*
 * Service worker de las apps instalables (personal y carta). Mínimo a propósito: los pedidos llegan por
 * socket y la API nunca se cachea. Solo guarda los assets inmutables de Next para que la
 * pantalla vuelva rápido después de un corte.
 */
const CACHE = 'gastro-static-v1';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith('/_next/static/')) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(request);
      if (hit) return hit;
      const res = await fetch(request);
      if (res.ok) void cache.put(request, res.clone());
      return res;
    }),
  );
});
