const SHELL_CACHE = 'mt-shell-v1';
const MEDIA_CACHE = 'mt-media-v1';
const MAX_MEDIA_ENTRIES = 80;

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== MEDIA_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isBypassRequest(request, url) {
  if (request.method !== 'GET') return true;
  if (request.headers.has('authorization') || request.headers.has('x-admin-2fa')) return true;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/p/')) return true;
  if (
    url.hostname.endsWith('.googleapis.com') ||
    url.hostname.endsWith('.firebaseio.com') ||
    url.hostname.endsWith('.firebaseapp.com') ||
    url.hostname.includes('identitytoolkit') ||
    url.hostname.includes('securetoken')
  ) {
    return true;
  }
  return false;
}

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length > maxEntries) {
    const excess = keys.length - maxEntries;
    await Promise.all(keys.slice(0, excess).map((k) => cache.delete(k)));
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (isBypassRequest(request, url)) return;

  if (url.protocol !== 'https:') return;

  // Read-only public CDN images (Cloudinary / YouTube thumbnails): stale-while-revalidate
  if (url.hostname === 'res.cloudinary.com' || url.hostname === 'i.ytimg.com') {
    event.respondWith(
      caches.open(MEDIA_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((res) => {
            if (res && res.status === 200 && (res.type === 'basic' || res.type === 'cors')) {
              void cache.put(request, res.clone()).then(() => trimCache(MEDIA_CACHE, MAX_MEDIA_ENTRIES));
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkPromise;
      }),
    );
    return;
  }

  // Same-origin static assets (immutable Vite bundles, icons, fonts)
  if (url.origin === self.location.origin && url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const res = await fetch(request);
        if (res && res.status === 200) {
          void cache.put(request, res.clone());
        }
        return res;
      }),
    );
  }
});
