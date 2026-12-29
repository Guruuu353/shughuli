// Web push: the same notification that goes to the open app also reaches a closed phone.
import webpush from 'web-push'
import { one, q, exec } from '../db.js'
import { config } from '../config.js'

let keys = null
// Keys come from VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY, otherwise they are generated once and kept in the database.
export async function vapid() {
  if (keys) return keys
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) keys = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY }
  else {
    const g = webpush.generateVAPIDKeys()
    await exec('insert into push_keys(id, public_key, private_key) values (1,$1,$2) on conflict (id) do nothing', [g.publicKey, g.privateKey])
    keys = await one('select public_key, private_key from push_keys where id = 1')
  }
  return keys
}
const subject = () => process.env.VAPID_SUBJECT || (config.appUrl.startsWith('https://') ? config.appUrl : 'mailto:support@shughuli.app')

// The server posts to whatever address a browser registers, so only real push services are accepted.
const HOSTS = [/(^|\.)fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/]
export function allowedEndpoint(url) {
  try { const u = new URL(url); return u.protocol === 'https:' && HOSTS.some((h) => h.test(u.hostname)) } catch { return false }
}

const pathFor = (data = {}) => data.url || (data.orderId ? `/track/${data.orderId}` : data.liveId ? `/live/${data.liveId}` : '/')

export async function sendPush(userId, { id, title, body, type, data }) {
  const subs = await q('select endpoint, p256dh, auth from push_subscriptions where user_id = $1', [userId])
  if (!subs.length) return
  const k = await vapid()
  const payload = JSON.stringify({ title, body: body || '', tag: data?.orderId ? `order-${data.orderId}` : `n-${id}`, url: pathFor(data), type })
  await Promise.all(subs.map((s) => webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload,
    { TTL: 3600, urgency: 'high', timeout: 8000, vapidDetails: { subject: subject(), publicKey: k.publicKey, privateKey: k.privateKey } })
    .catch(async (e) => {
      // the browser dropped this subscription: forget it
      if (e.statusCode === 404 || e.statusCode === 410) await exec('delete from push_subscriptions where endpoint = $1', [s.endpoint])
      else console.error('[push]', e.statusCode || e.message)
    })))
}
