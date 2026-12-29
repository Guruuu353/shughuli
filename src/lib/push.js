// Turning phone notifications on and off for this device.
import { api } from '../api/client'

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const bytes = (b64) => Uint8Array.from(atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
async function registration() {
  const r = await navigator.serviceWorker.getRegistration()
  if (!r) throw new Error('Open the installed app (or the live site) to turn notifications on')
  return navigator.serviceWorker.ready
}
export async function currentSubscription() {
  if (!pushSupported()) return null
  const r = await navigator.serviceWorker.getRegistration()
  return r ? r.pushManager.getSubscription() : null
}
export async function enablePush() {
  if (!pushSupported()) throw new Error('This browser cannot receive notifications. On iPhone, add the app to the home screen first.')
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications are blocked. Allow them in your browser settings for this site.')
  const reg = await registration()
  const { key } = await api.get('/push/key')
  const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }))
  await api.post('/push/subscribe', sub.toJSON())
}
export async function disablePush() {
  const sub = await currentSubscription()
  if (!sub) return
  await api.post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {}) // the token is read before sign-out clears it
  await sub.unsubscribe()
}
// after sign-in: if this phone already allowed notifications, attach it to this account
export async function syncPush() {
  try { const sub = await currentSubscription(); if (sub && Notification.permission === 'granted') await api.post('/push/subscribe', sub.toJSON()) } catch { /* try again next time */ }
}
