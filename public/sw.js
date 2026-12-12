// Replaced by scripts/build-sw.mjs in the static export only.
const shell = /* PRECACHE */ null;

if (shell) {
  const prefix = 'sonarus-shell-';
  const name = prefix + shell.version;
  const assets = new Set(shell.assets);

  self.addEventListener('install', (event) => {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(name);
        // Activate only after every file for this build has been stored.
        await cache.addAll(
          shell.assets.map(
            (url) => new Request(new URL(url, self.location.origin), { cache: 'reload' }),
          ),
        );
        await self.skipWaiting();
      })(),
    );
  });

  self.addEventListener('activate', (event) => {
    event.waitUntil(
      (async () => {
        const names = await caches.keys();
        const obsolete = names.filter(
          (key) => key === 'harmonic-intake-v1' || (key.startsWith(prefix) && key !== name),
        );
        await Promise.all(obsolete.map((key) => caches.delete(key)));
        await self.clients.claim();
      })(),
    );
  });

  self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;
    const path = url.pathname === '/index.html' ? '/' : url.pathname;
    if (!assets.has(path) || (path === '/' && request.mode !== 'navigate')) return;

    event.respondWith(
      (async () => {
        const cache = await caches.open(name);
        // Prefer a fresh document online. Only the matching exported shell is a fallback.
        if (path === '/') {
          try {
            const response = await fetch(request);
            if (response.status < 500) return response;
            return (await cache.match(path)) || response;
          } catch (error) {
            const fallback = await cache.match(path);
            if (fallback) return fallback;
            throw error;
          }
        }
        // Static files are versioned with the worker, including lazy chunks and fonts.
        return (await cache.match(path)) || fetch(request);
      })(),
    );
  });
}
