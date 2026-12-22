/*
 * Service worker de las apps instalables (personal y carta). Guarda las pantallas y sus archivos
 * para abrirlas sin conexión. La API nunca pasa por acá: los datos los guarda la app en IndexedDB
 * (lib/persistence.ts) y los cambios pendientes, en su cola (lib/outbox).
 */
const STATIC = 'gastro-static-v1';
const PAGES = 'gastro-pages-v1';
const IMAGES = 'gastro-images-v1';
const LIMITS = { [STATIC]: 500, [PAGES]: 300, [IMAGES]: 150 };

const OFFLINE_URL = '/offline';
/** Con mala señal, a los 4 s se muestra lo guardado en vez de seguir esperando. */
const PAGE_TIMEOUT_MS = 4000;
const PAGE_FRESH_MS = 6 * 60 * 60 * 1000;
const SAVE_PAUSE_MS = 150;
const ASSET_RE = /static\/(?:chunks|css|media)\/[\w.~/-]+\.(?:js|css|woff2)/g;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(savePage(OFFLINE_URL).catch(() => undefined));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !(k in LIMITS)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'save' || !Array.isArray(event.data.urls)) return;
  event.waitUntil(savePages(event.data.urls));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/_next/static/')) event.respondWith(cacheFirst(event, STATIC));
  else if (url.pathname === '/_next/image') event.respondWith(cacheFirst(event, IMAGES));
  else if (request.mode === 'navigate' && !url.pathname.startsWith('/api/')) {
    event.respondWith(page(event, url.pathname));
  }
});

async function put(cacheName, key, response) {
  const cache = await caches.open(cacheName);
  await cache.put(key, response);
  await trim(cacheName);
}

async function trim(cacheName) {
  const cache = await caches.open(cacheName);
  // `keys()` va de lo más viejo a lo más nuevo.
  const keys = await cache.keys();
  const extra = keys.slice(0, -LIMITS[cacheName]);
  await Promise.all(extra.map((k) => cache.delete(k)));
}

async function cacheFirst(event, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(event.request);
  if (hit) return hit;
  const res = await fetch(event.request);
  if (res.ok) event.waitUntil(put(cacheName, event.request, res.clone()).catch(() => undefined));
  return res;
}

/** Una redirección (al login) o un error no reemplazan la copia buena. */
const isPage = (res) =>
  res.ok && !res.redirected && (res.headers.get('content-type') ?? '').includes('text/html');

/** Red primero; si falla o tarda, la copia guardada (sin importar los parámetros de la URL). */
async function page(event, pathname) {
  const cache = await caches.open(PAGES);
  const saved = await cache.match(pathname);
  const network = fetch(event.request).then((res) => {
    if (res.status >= 502 && res.status <= 504) throw new Error('gateway');
    if (isPage(res)) {
      event.waitUntil(put(PAGES, pathname, res.clone()).catch(() => undefined));
    }
    return res;
  });
  try {
    if (!saved) return await network;
    const timeout = new Promise((_, reject) => {
      setTimeout(() => reject(new Error('timeout')), PAGE_TIMEOUT_MS);
    });
    return await Promise.race([network, timeout]);
  } catch {
    network.catch(() => undefined);
    return saved ?? (await cache.match(OFFLINE_URL)) ?? Response.error();
  }
}

/** Guarda una pantalla y los archivos que nombra, para que también pueda hidratarse. */
async function savePage(pathname) {
  const res = await fetch(pathname, { credentials: 'same-origin' });
  if (!isPage(res)) return;
  const html = await res.clone().text();
  const cache = await caches.open(STATIC);
  const assets = [...new Set(html.match(ASSET_RE) ?? [])].map((path) => `/_next/${path}`);
  await Promise.all(
    assets.map(async (asset) => {
      if (await cache.match(asset)) return;
      const file = await fetch(asset);
      if (file.ok) await cache.put(asset, file);
    }),
  );
  await put(PAGES, pathname, res);
  await trim(STATIC);
}

/** Guardada hace poco: abrirla ya la renueva, no hace falta volver a pedirla. */
async function isFresh(pathname) {
  const saved = await caches.match(pathname, { cacheName: PAGES });
  return saved && Date.now() - Date.parse(saved.headers.get('date') ?? '') < PAGE_FRESH_MS;
}

let saving = Promise.resolve();

/** De a una y con pausas, para no competir con lo que la persona está usando. */
function savePages(urls) {
  saving = saving.then(async () => {
    for (const url of urls) {
      if (typeof url !== 'string' || !/^\/(?!\/|api\/)/.test(url) || (await isFresh(url))) continue;
      await savePage(url).catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, SAVE_PAUSE_MS));
    }
  });
  return saving;
}
