const CACHE_NAME = 'strikefront-ops-v1.1.0';

const CORE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/css/style.css',
  '/js/pwa.js',
  '/js/storage.js',
  '/js/audio.js',
  '/js/textures.js',
  '/js/weapons.js',
  '/js/map.js',
  '/js/bots.js',
  '/js/controls.js',
  '/js/game.js',
  '/js/main.js',
  '/api/icon?size=192',
  '/api/icon?size=512',
  'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((networkResp) => {
        if (networkResp && (networkResp.status === 200 || networkResp.type === 'cors')) {
          const clone = networkResp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return networkResp;
      }).catch(() => cached);
    })
  );
});
