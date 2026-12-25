const CACHE = 'egg-runner';
const NETWORK_TIMEOUT_MS = 4000;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(url.pathname.includes('/assets/') ? cacheFirst(req) : networkFirst(req));
});

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  const network = fetch(req).then(async (res) => {
    if (res.ok) {
      await cache.put(req, res.clone());
      if (req.mode === 'navigate') pruneAssets(cache, await res.clone().text());
    }
    return res;
  });
  network.catch(() => {});
  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT_MS, null));
  try {
    const res = await Promise.race([network, timeout]);
    if (res) return res;
  } catch {
  }
  const hit = await cache.match(req, { ignoreSearch: true });
  if (hit) return hit;
  return network;
}

async function pruneAssets(cache, html) {
  const keep = new Set(html.match(/assets\/[^"'\s)]+/g) ?? []);
  for (const req of await cache.keys()) {
    const path = new URL(req.url).pathname;
    const i = path.indexOf('assets/');
    if (i >= 0 && !keep.has(path.slice(i))) await cache.delete(req);
  }
}
