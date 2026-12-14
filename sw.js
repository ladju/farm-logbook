const CACHE_PREFIX = 'pelagic-grove-shell-';
const CACHE_NAME = `${CACHE_PREFIX}v4`;
const CORE_ASSETS = [
  './',
  './index.html',
  './favicon.svg',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
  './manifest.webmanifest',
];

function resolveScoped(assetPath) {
  const scopeUrl = self.registration?.scope || `${self.location.origin}/`;
  const clean = assetPath.startsWith('/') ? assetPath.slice(1) : assetPath;
  return new URL(clean, scopeUrl).toString();
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      let assetList = CORE_ASSETS;
      try {
        const res = await fetch(resolveScoped('precache-manifest.json'), {
          cache: 'no-store',
        });
        if (res.ok) {
          const manifest = await res.json();
          if (Array.isArray(manifest.assets) && manifest.assets.length > 0) {
            assetList = manifest.assets;
          }
        }
      } catch {
        // Dev mode or offline install: fall back to core shell assets
      }
      await Promise.all(
        assetList.map((url) =>
          cache.add(resolveScoped(url)).catch(() => undefined)
        )
      );
    })()
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (
    request.method !== 'GET' ||
    url.pathname.includes('/api/') ||
    url.pathname.includes('/ws-sync') ||
    url.origin !== self.location.origin
  ) {
    return;
  }

  // Immutable hashed chunks & uploaded images: cache-first for instant offline load
  if (url.pathname.includes('/assets/') || url.pathname.includes('/uploads/')) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response && response.status === 200) {
              const cloned = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, cloned));
            }
            return response;
          })
      )
    );
    return;
  }

  // HTML / shell navigation: network-first with offline cache fallback
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.status === 200) {
          const cloned = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, cloned));
        }
        return response;
      })
      .catch(() =>
        caches
          .match(request)
          .then((cached) => cached || caches.match(resolveScoped('index.html')))
      )
  );
});
