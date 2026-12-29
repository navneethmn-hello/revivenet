const STATIC_CACHE = 'revive-static-v1';
const GUIDE_CACHE = 'revive-guides-v1';
const OFFLINE_URL = '/offline.html';

const PRECACHE_ASSETS = [
  '/',
  OFFLINE_URL,
  '/manifest.webmanifest',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
];

const NEVER_CACHE_PREFIXES = [
  '/api/auth',
  '/api/repairs',
  '/api/parts',
  '/api/admin',
  '/api/config',
  '/api/geocode',
  '/api/triage',
  '/api/gemini',
  '/api/passport',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== STATIC_CACHE && k !== GUIDE_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isPublicGuideApi(pathname) {
  return pathname.startsWith('/api/ifixit/guides/');
}

function shouldNeverCacheApi(request, url) {
  if (request.headers.get('authorization')) return true;
  return NEVER_CACHE_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // API requests: Network-first, never cache user data/secrets/auth
  if (url.pathname.startsWith('/api/')) {
    if (shouldNeverCacheApi(request, url)) {
      event.respondWith(
        fetch(request).catch(
          () =>
            new Response(
              JSON.stringify({ ok: false, data: null, error: 'You are currently offline.' }),
              { status: 503, headers: { 'Content-Type': 'application/json' } }
            )
        )
      );
      return;
    }

    if (isPublicGuideApi(url.pathname)) {
      event.respondWith(
        fetch(request)
          .then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(GUIDE_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => caches.match(request))
      );
      return;
    }

    event.respondWith(fetch(request));
    return;
  }

  // Navigation requests: network-first with cached shell / offline fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && (url.pathname === '/' || url.pathname === '/diy')) {
            const copy = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() =>
          caches.match(request).then((cached) => cached || caches.match('/') || caches.match(OFFLINE_URL))
        )
    );
    return;
  }

  // Static assets: cache-first
  if (
    request.destination === 'script' ||
    request.destination === 'style' ||
    request.destination === 'image' ||
    request.destination === 'font' ||
    url.pathname.startsWith('/assets/')
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
    );
  }
});
