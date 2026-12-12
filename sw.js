// Squidley Flash Cards - service worker
// v3: relative paths so it works in a GitHub Pages sub-folder
// (old v2 used '/index.html' etc - that meant domain root, not the app folder,
//  so cache.addAll 404'd and the SW never installed)
const CACHE_NAME = 'flashcard-pwa-v3';
const ASSETS = [
  './',
  './index.html',
  './blue-platform.html',
  './manifest.json',
  './version.json',
  './icons/logo.png',
  './icons/watermark.png',
  './icons/watermark.jpg'
];

// Install - cache core assets. One missing file must NOT kill install,
// so cache each file individually instead of cache.addAll(ASSETS).
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      for (const url of ASSETS) {
        try { await cache.add(url); } catch (err) { /* keep going - missing icon must not break SW */ }
      }
    }).then(() => self.skipWaiting())
  );
});

// Activate - clean old caches
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // version.json + HTML: network-first, never serve stale version.
  // Old SW was cache-first for these, so an updated app online
  // still showed the old cached index.html / old version forever.
  const isVersion = url.pathname.endsWith('/version.json') || url.pathname.endsWith('version.json');
  const isHtml = req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/');
  if (isVersion || isHtml) {
    e.respondWith(
      fetch(req).then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(req, copy));
        }
        return res;
      }).catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
    );
    return;
  }

  // CDN / cross-origin -> stale-while-revalidate
  if (url.origin !== location.origin) {
    e.respondWith(
      caches.match(req).then(cached => {
        const fetchPromise = fetch(req).then(netRes => {
          if (netRes && netRes.ok) {
            const clone = netRes.clone();
            caches.open(CACHE_NAME).then(c => c.put(req, clone));
          }
          return netRes;
        }).catch(() => cached);
        return cached || fetchPromise;
      })
    );
    return;
  }

  // Same-origin images / icons / other assets: cache-first, fill cache on miss
  e.respondWith(
    caches.match(req).then(cached => {
      if (cached) return cached;
      return fetch(req).then(netRes => {
        if (netRes && netRes.ok && netRes.type === 'basic') {
          const clone = netRes.clone();
          caches.open(CACHE_NAME).then(c => c.put(req, clone));
        }
        return netRes;
      });
    })
  );
});
