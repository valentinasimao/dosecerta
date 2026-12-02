/* DoseCerta service worker — offline app + offline catalogue.
 * - Pages and catalogo/meta.json: network first, cached copy when offline.
 * - ofertas/ (pharmacy prices, price history): never cached — always the current publication.
 * - Built assets and catalogue shards (catalogo/<versao>/…): cache first — their paths change with every version.
 * - The big search index (busca.json) is not cached here: the app keeps it in IndexedDB.
 * Bump VERSION to drop old caches. */
const VERSION = 'dosecerta-v3' // v3: drops any cached price files from v2

// Cache the app shell and every screen's code up front, so any screen opens offline after the first visit.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then(async (c) => {
      await c.addAll(['./', './index.html', './manifest.webmanifest', './icons/icon-192.png'])
      try {
        const files = await (await fetch('./precache.json', { cache: 'no-cache' })).json()
        await c.addAll(files.map((f) => './' + f))
      } catch {
        /* dev server or missing list: screens are cached as they are opened */
      }
    }),
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  )
})

function networkFirst(req, key) {
  return fetch(req)
    .then((res) => {
      if (res.ok) {
        const copy = res.clone()
        caches.open(VERSION).then((c) => c.put(key || req, copy))
      }
      return res
    })
    .catch(() => caches.match(key || req, { ignoreVary: true }))
}

function cacheFirst(req) {
  return caches.match(req, { ignoreVary: true }).then(
    (hit) =>
      hit ||
      fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone()
          caches.open(VERSION).then((c) => c.put(req, copy))
        }
        return res
      }),
  )
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  if (req.mode === 'navigate') return event.respondWith(networkFirst(req, './index.html'))
  if (url.pathname.endsWith('/busca.json')) return // IndexedDB holds it
  // Pharmacy offers and price history are never kept for offline use: a price must come from the
  // current publication (and disappear at once if a source asks for removal). Buying needs a
  // connection anyway.
  if (url.pathname.includes('/ofertas/')) return
  if (url.pathname.endsWith('/catalogo/meta.json')) return event.respondWith(networkFirst(req))
  if (url.pathname.includes('/assets/') || /\/catalogo\/[^/]+\/(p|ean)\//.test(url.pathname)) return event.respondWith(cacheFirst(req))
  event.respondWith(networkFirst(req))
})

// Tapping a reminder opens (or focuses) the app.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => 'focus' in c)
      return open ? open.focus() : self.clients.openWindow('./')
    }),
  )
})
