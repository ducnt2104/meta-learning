const SHELL_CACHE = 'metalearn-shell-v2';
const LIB_CACHE = 'metalearn-library-v2';
const SHELL_URLS = ['/', '/index.html', '/icon.svg', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_URLS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== LIB_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Library API items: stale-while-revalidate for offline interactive labs
  if (url.pathname.startsWith('/api/library')) {
    event.respondWith(
      caches.open(LIB_CACHE).then(async (cache) => {
        try {
          const networkRes = await fetch(req);
          if (networkRes && networkRes.ok) {
            cache.put(req, networkRes.clone());
          }
          return networkRes;
        } catch {
          const cached = await cache.match(req);
          if (cached) return cached;
          return new Response(JSON.stringify({ error: 'Ngoại tuyến và chưa có dữ liệu cache' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      })
    );
    return;
  }

  // Other API requests: network only (caller handles offline queue/fallback)
  if (url.pathname.startsWith('/api/')) return;

  // Static assets (.wasm, .js, .css, fonts, icons): cache-first
  if (/\.(?:js|mjs|css|wasm|woff2?|ttf|svg|png|jpg|webp|webmanifest)$/i.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        });
      })
    );
    return;
  }

  // SPA navigation requests: network-first, fallback to cached index.html
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() =>
        caches.match('/index.html').then((cached) => cached || caches.match('/'))
      )
    );
  }
});

// Background Sync notification to open clients to flush IndexedDB submission_queue
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-exam-submissions') {
    event.waitUntil(
      self.clients.matchAll({ includeUncontrolled: true, type: 'window' }).then((clients) => {
        for (const client of clients) {
          client.postMessage({ type: 'FLUSH_SUBMISSION_QUEUE' });
        }
      })
    );
  }
});
