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
  let kind, testId
  try {
    const data = event.data?.json()
    kind = data?.kind
    testId = data?.testId
  } catch {
    kind = 'notice'
  }
  const body =
    kind === 'test'
      ? 'Test notification received. Background alerts are working on this device.'
      : kind === 'revision'
        ? 'A notice was revised. Open NoticeWise to check the changes.'
        : kind === 'reminder'
          ? 'A new campus reminder is available.'
          : 'A new notice is available. Open NoticeWise to read it.'
  event.waitUntil(
    (async () => {
      await self.registration.showNotification('NoticeWise', {
        body,
        icon: '/icon-192.png',
        tag: kind === 'test' ? 'noticewise-test' : 'noticewise-update',
      })
      if (kind === 'test' && testId) {
        for (const client of await self.clients.matchAll({ type: 'window' }))
          client.postMessage({ type: 'noticewise-test-received', testId })
      }
    })(),
  )
})
