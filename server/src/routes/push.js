import { Router } from 'express'
import { z } from 'zod'
import { one, exec } from '../db.js'
import { requireAuth } from '../middleware/auth.js'
import { allowedEndpoint, vapid } from '../lib/push.js'
import { notify } from '../lib/notify.js'
import { wrap, parse, badRequest } from '../lib/errors.js'

export const mount = '/push'
const r = Router()

r.get('/key', wrap(async (_req, res) => res.json({ key: (await vapid()).publicKey })))

const sub = z.object({ endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }) })
r.post('/subscribe', requireAuth, wrap(async (req, res) => {
  const b = parse(sub, req.body)
  if (!allowedEndpoint(b.endpoint)) throw badRequest('This browser push service is not supported')
  // one phone, one owner: signing in as someone else moves the subscription
  await exec(`insert into push_subscriptions(endpoint, user_id, p256dh, auth) values ($1,$2,$3,$4)
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`, [b.endpoint, req.user.id, b.keys.p256dh, b.keys.auth])
  res.status(201).json({ ok: true })
}))

r.post('/unsubscribe', requireAuth, wrap(async (req, res) => {
  const { endpoint } = parse(z.object({ endpoint: z.string().max(1000) }), req.body)
  await exec('delete from push_subscriptions where endpoint = $1 and user_id = $2', [endpoint, req.user.id])
  res.json({ ok: true })
}))

r.post('/test', requireAuth, wrap(async (req, res) => {
  const recent = await one(`select 1 as x from notifications where user_id = $1 and type = 'push_test' and created_at > now() - interval '30 seconds'`, [req.user.id])
  if (!recent) await notify(req.user.id, { type: 'push_test', title: 'Shughuli notifications are on', body: 'Order updates will reach this phone.' })
  res.json({ ok: true })
}))

export default r
