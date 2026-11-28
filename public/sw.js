// Service Worker: offline shell + dlaždice mapy. Dáta z API sa NEcachujú tu (rieši IndexedDB v appke).
const CACHE = 'fns-shell-v3'
const TILES = 'fns-tiles-v1'
const MAX_TILES = 1500
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icon.svg']

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)))
  self.skipWaiting()
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE && k !== TILES).map((k) => caches.delete(k))),
    ),
  )
  self.clients.claim()
})

async function trimTiles(cache) {
  const keys = await cache.keys()
  if (keys.length > MAX_TILES) {
    await Promise.all(keys.slice(0, keys.length - MAX_TILES).map((k) => cache.delete(k)))
  }
}

// Push notifikácie
self.addEventListener('push', (e) => {
  let d = {}
  try { d = e.data ? e.data.json() : {} } catch { d = { title: 'Festival', body: e.data ? e.data.text() : '' } }
  e.waitUntil(
    self.registration.showNotification(d.title || 'Festival', {
      body: d.body || '', icon: '/icon.svg', badge: '/icon.svg', tag: d.tag, renotify: Boolean(d.tag),
      requireInteraction: d.urgent === true, vibrate: d.urgent ? [300, 100, 300, 100, 600] : [120],
      data: { url: d.url || '/' },
    }),
  )
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = (e.notification.data && e.notification.data.url) || '/'
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) { if ('focus' in c) { c.navigate(url); return c.focus() } }
      return self.clients.openWindow(url)
    }),
  )
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  const url = new URL(req.url)
  if (req.method !== 'GET') return

  // Dlaždice OpenStreetMap: najprv cache, potom sieť (funguje offline na predstiahnutej oblasti)
  if (url.hostname === 'tile.openstreetmap.org') {
    e.respondWith(
      caches.open(TILES).then(async (cache) => {
        const hit = await cache.match(req)
        if (hit) return hit
        try {
          const res = await fetch(req)
          if (res.ok || res.type === 'opaque') {
            cache.put(req, res.clone())
            void trimTiles(cache)
          }
          return res
        } catch {
          return new Response('', { status: 504 })
        }
      }),
    )
    return
  }

  if (url.origin !== self.location.origin) return

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match('/index.html')))
    return
  }
  e.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && url.pathname.startsWith('/assets/')) {
            const copy = res.clone()
            caches.open(CACHE).then((c) => c.put(req, copy))
          }
          return res
        }),
    ),
  )
})
