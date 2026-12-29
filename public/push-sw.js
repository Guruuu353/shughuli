/* Push handlers, loaded into the service worker. */
self.addEventListener('push', (event) => {
  let d = {}
  try { d = event.data.json() } catch { /* empty push */ }
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    // the open app already shows it on screen
    if (open.some((c) => c.visibilityState === 'visible' && c.focused) && d.type !== 'push_test') return
    await self.registration.showNotification(d.title || 'Shughuli', { body: d.body || '', icon: '/icon-192.png', badge: '/icon-192.png', tag: d.tag, renotify: !!d.tag, vibrate: [200, 100, 200], data: { url: d.url || '/' } })
  })())
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const c = open[0]
    if (c) { await c.focus(); if (c.navigate) await c.navigate(url).catch(() => {}); return }
    await self.clients.openWindow(url)
  })())
})
