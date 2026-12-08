// Egg Runner's service worker (registered by src/pwa.ts in production builds only).
//
// - Hashed build files (assets/*) never change, so they're served from the cache first.
// - Everything else (index.html, the manifest, icons) is fetched from the network first, so a new
//   deploy shows up on the next launch while online; offline, the cached copy is used.
// - When a fresh index.html arrives, cached assets it no longer names (an older build's) are deleted.
// No version number to bump: a deploy changes index.html and the asset names, and that's enough.

const CACHE = 'egg-runner';
/** Offline or slow: after this long the cached page is used instead of waiting for the network. */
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
  network.catch(() => {}); // a late failure after the timeout isn't an error
  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT_MS, null));
  try {
    const res = await Promise.race([network, timeout]);
    if (res) return res;
  } catch {
    // offline: fall through to the cache
  }
  const hit = await cache.match(req, { ignoreSearch: true });
  if (hit) return hit;
  return network; // nothing cached yet: wait for the network after all
}

/** Deletes cached build files the current index.html doesn't name (left over from an older deploy). */
async function pruneAssets(cache, html) {
  const keep = new Set(html.match(/assets\/[^"'\s)]+/g) ?? []);
  for (const req of await cache.keys()) {
    const path = new URL(req.url).pathname;
    const i = path.indexOf('assets/');
    if (i >= 0 && !keep.has(path.slice(i))) await cache.delete(req);
  }
}
