const ADMIN_SHELL_CACHE = 'mt-admin-shell-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== ADMIN_SHELL_CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (request.headers.has('authorization') || request.headers.has('x-admin-2fa')) return;

  const url = new URL(request.url);
  if (
    url.protocol !== 'https:' ||
    url.origin !== self.location.origin ||
    !url.pathname.includes('/assets/')
  ) {
    return;
  }

  // Only static hashed asset bundles are cached in admin; API & Firestore responses never touch SW cache
  event.respondWith(
    caches.open(ADMIN_SHELL_CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) return cached;
      const res = await fetch(request);
      if (res && res.status === 200) {
        void cache.put(request, res.clone());
      }
      return res;
    }),
  );
});
