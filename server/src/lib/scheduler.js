// Once a minute: chase orders that are about to run out of time, and ring riders when a booked order's window opens.
import { q, one, exec } from '../db.js'
import { getSettings } from '../settings.js'
import { notify } from './notify.js'
import { loadOrder, dispatch, claimAlert, radiusFor, inDispatchWindow } from './orderFlow.js'
import { windowText } from './schedule.js'

export async function runSweep(now = Date.now()) {
  const s = await getSettings()
  const out = { dispatched: 0, providerReminders: 0, riderReminders: 0, overdue: 0 }
  const rows = await q(`select id from orders where status in ('placed','accepted','ready','assigned','picked_up','on_the_way') order by created_at limit 300`)
  for (const { id } of rows) {
    const o = await loadOrder(id)
    const from = o.scheduledFrom ? new Date(o.scheduledFrom).getTime() : null
    const to = o.scheduledTo ? new Date(o.scheduledTo).getTime() : null
    const age = now - new Date(o.createdAt).getTime()

    if (o.status === 'placed' && o.providerStatus === 'pending' && o.providerUserId && (from ? from - now <= 2 * 3600_000 : age >= 5 * 60_000) && (await claimAlert(id, 'provider'))) {
      await notify(o.providerUserId, { type: 'order', title: `Waiting for you: order ${id}`, body: `${windowText(o)}. Accept it now or reject so the customer can go elsewhere.`, data: { orderId: id, urgent: true } })
      out.providerReminders++
    }
    if (o.status === 'ready' && !o.riderId && inDispatchWindow(o, s, now)) {
      // ring once when the window opens, and again when the search area widens
      const radius = radiusFor(o, s, now)
      if (o.alerts?.dispatched == null || radius > o.alerts.dispatched) { await dispatch(o); out.dispatched++ }
    }
    if (o.status === 'assigned' && o.riderUserId && (from ? from - now <= 30 * 60_000 : now - new Date(o.assignedAt).getTime() >= 15 * 60_000) && (await claimAlert(id, 'rider'))) {
      await notify(o.riderUserId, { type: 'job', title: `Collect order ${id} now`, body: `${from ? windowText(o) : 'The customer is waiting'}. Head to ${o.pickup?.name || 'the pickup'}.`, data: { orderId: id, urgent: true } })
      out.riderReminders++
    }
    if (to && now > to && (await claimAlert(id, 'overdue'))) {
      const body = `Order ${id} was due ${windowText(o)}.`
      await notify(o.customerId, { type: 'order', title: 'Your order is running late', body: `${body} We are chasing it. You can contact support from the order page.`, data: { orderId: id } })
      for (const uid of [o.providerUserId, o.riderUserId].filter(Boolean)) await notify(uid, { type: 'order', title: 'Overdue order', body, data: { orderId: id, urgent: true } })
      for (const a of await q(`select id from users where 'admin' = any(roles) and status = 'active'`)) await notify(a.id, { type: 'admin', title: 'Overdue order', body, data: { orderId: id } })
      out.overdue++
    }
  }
  await exec('delete from passkey_challenges where expires_at < now()')
  return out
}

let timer = null
export function startScheduler() {
  if (timer || process.env.NODE_ENV === 'test') return
  timer = setInterval(() => runSweep().catch((e) => console.error('[sweep]', e.message)), 60_000)
  timer.unref?.()
}
