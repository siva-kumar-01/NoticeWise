self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(version)
      .then((cache) => cache.addAll(assets))
      .then(() => self.skipWaiting()),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith('noticewise-') && k !== version).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (
    event.request.method !== 'GET' ||
    url.origin !== location.origin ||
    url.pathname.startsWith('/api/')
  )
    return
  const name = url.pathname === '/' ? '/index.html' : url.pathname
  if (assets.includes(name))
    event.respondWith(
      caches.open(version).then(async (cache) => (await cache.match(name)) || fetch(event.request)),
    )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window' })
      .then((list) => list[0]?.focus() || self.clients.openWindow('/')),
  )
})
self.addEventListener('push', (event) => {
  let kind
  try {
    kind = event.data?.json()?.kind
  } catch {
    kind = 'notice'
  }
  const body =
    kind === 'revision'
      ? 'A notice was revised. Open NoticeWise to check the changes.'
      : kind === 'reminder'
        ? 'A new campus reminder is available.'
        : 'A new notice is available. Open NoticeWise to read it.'
  event.waitUntil(
    self.registration.showNotification('NoticeWise', {
      body,
      icon: '/icon-192.png',
      tag: 'noticewise-update',
    }),
  )
})
