// Scoped Service Worker for /badminton (offline-first, strictly same-origin, read-only cache)
const CACHE_NAME = 'badminton-pwa-v3'
const PRECACHE_URLS = [
  '/badminton',
  '/badminton/manifest.webmanifest',
  '/badminton/icon.svg',
  '/badminton/icon-192.png',
  '/badminton/icon-512.png',
  '/badminton/icon-maskable-512.png'
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('badminton-pwa-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  )
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Navigation requests to /badminton: Network-First with Cache Fallback
  if (request.mode === 'navigate' && url.pathname.startsWith('/badminton')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && !response.redirected) {
            const copy = response.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put('/badminton', copy))
          }
          return response
        })
        .catch(() => caches.match('/badminton').then((cached) => cached || Response.error()))
    )
    return
  }

  // Immutable Nuxt build chunks: Cache-First
  if (url.pathname.startsWith('/_nuxt/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached
        return fetch(request).then((response) => {
          if (response.ok && !response.redirected) {
            const copy = response.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy))
          }
          return response
        })
      })
    )
    return
  }

  // Static /badminton/* assets: Stale-While-Revalidate
  if (url.pathname.startsWith('/badminton/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response.ok && !response.redirected) {
              const copy = response.clone()
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy))
            }
            return response
          })
          .catch(() => cached || Response.error())
        return cached || networkFetch
      })
    )
  }
})
