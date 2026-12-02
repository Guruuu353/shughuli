import { Router } from 'express'
import { z } from 'zod'
import { q, one, exec } from '../db.js'
import { wrap, parse, forbidden, invalid, conflict, notFound } from '../lib/errors.js'
import { requireAuth } from '../middleware/auth.js'
import { rt } from '../lib/realtime.js'
import {
  getMyProvider, openJobs, riderAccept, riderRelease, riderProgress, pingFromUser, listOrders, loadOrder, orderEvents, shapeOrder, viewerOf,
  RIDER_ACTIVE, recordPing,
} from '../lib/orderFlow.js'

export const mount = '/rider'
const r = Router()
r.use(requireAuth)

const num = (min, max) => z.coerce.number().min(min).max(max)

// every route below needs an approved rider/mover account
const rider = wrap(async (req, _res, next) => {
  const p = await getMyProvider(req.user.id, ['rider', 'mover'])
  if (!p) throw forbidden('Apply as a rider first')
  if (p.status !== 'approved') throw forbidden('Your rider account is not approved yet')
  req.rider = { ...p, userId: req.user.id }
  next()
})
r.use(rider)

const status = (req, p) => ({ online: p.online, locationConsent: req.user.locationConsent, type: p.type, tier: p.tier, rating: p.ratingAvg, jobsDone: p.jobsDone, lastPingAt: p.lastPingAt })
r.get('/me', wrap(async (req, res) => {
  const p = await one('select * from providers where id = $1', [req.rider.id])
  const active = await one('select count(*)::int as n from orders where rider_id = $1 and status = any($2::text[])', [p.id, RIDER_ACTIVE])
  res.json({ ...status(req, p), activeJobs: active.n })
}))

// Going online needs location consent (stored on the user). Pass locationConsent:true to grant it in the same call.
r.post('/online', wrap(async (req, res) => {
  const b = parse(z.object({ online: z.boolean(), locationConsent: z.boolean().optional(), lat: num(-90, 90).optional(), lng: num(-180, 180).optional(), accuracy: num(0, 100000).optional() }), req.body)
  let consent = req.user.locationConsent
  if (b.online) {
    if (!consent && b.locationConsent !== true) throw invalid('Allow location sharing to go online - customers and dispatch need it', { locationConsent: 'Required' })
    if (!consent) { await exec('update users set location_consent = true, updated_at = now() where id = $1', [req.user.id]); consent = true }
  }
  const p = await one('update providers set online = $2, updated_at = now() where id = $1 returning *', [req.rider.id, b.online])
  if (b.online && b.lat != null && b.lng != null) await recordPing(p, { lat: b.lat, lng: b.lng, accuracy: b.accuracy ?? null })
  rt.admin('rider:online', { riderId: p.id, online: p.online })
  const fresh = await one('select last_lat, last_lng from providers where id = $1', [p.id])
  res.json({ ...status({ user: { locationConsent: consent } }, p), hasPosition: fresh.lastLat != null })
}))

r.post('/ping', wrap(async (req, res) => {
  const b = parse(z.object({ lat: num(-90, 90), lng: num(-180, 180), heading: num(0, 360).nullable().optional(), speed: num(0, 100).nullable().optional(), accuracy: num(0, 100000).nullable().optional() }), req.body)
  res.json(await pingFromUser(req.user.id, b))
}))

// Open jobs near the rider (nearest pickup first). Position: ?lat&lng or the last ping.
r.get('/jobs', wrap(async (req, res) => {
  const f = parse(z.object({ lat: num(-90, 90).optional(), lng: num(-180, 180).optional() }), req.query)
  const p = await one('select * from providers where id = $1', [req.rider.id])
  const pos = f.lat != null && f.lng != null ? { lat: f.lat, lng: f.lng } : p.lastLat != null ? { lat: p.lastLat, lng: p.lastLng } : null
  if (!pos) throw invalid('Share your location to see nearby jobs', { lat: 'Required' })
  res.json(await openJobs(p, pos))
}))

r.post('/jobs/:orderId/accept', wrap(async (req, res) => {
  const o = await riderAccept(String(req.params.orderId).toUpperCase(), req.rider)
  res.json(shapeOrder(o, viewerOf(req.user), await orderEvents(o.id)))
}))
r.post('/jobs/:orderId/release', wrap(async (req, res) => {
  const o = await loadOrder(String(req.params.orderId).toUpperCase())
  if (!o || o.riderId !== req.rider.id) throw notFound('Job not found')
  await riderRelease(o, req.rider, req.user)
  res.json({ ok: true })
}))

r.post('/orders/:id/status', wrap(async (req, res) => {
  const b = parse(z.object({
    status: z.enum(['picked_up', 'on_the_way', 'delivered']), code: z.string().trim().max(10).optional(),
    actualItemsTotal: z.coerce.number().int().min(0).max(5_000_000).optional(), receiptUrl: z.string().max(500).optional(), proofUrl: z.string().max(500).optional(),
    lat: num(-90, 90).optional(), lng: num(-180, 180).optional(),
  }), req.body)
  const o = await loadOrder(String(req.params.id).toUpperCase())
  if (!o || o.riderId !== req.rider.id) throw notFound('Job not found')
  const out = await riderProgress(o, req.rider, b.status, b)
  res.json(shapeOrder(out, viewerOf(req.user), await orderEvents(o.id)))
}))

r.get('/active', wrap(async (req, res) => {
  const rows = await listOrders('o.rider_id = $1 and o.status = any($2::text[])', [req.rider.id, RIDER_ACTIVE], { order: 'o.assigned_at asc' })
  const v = viewerOf(req.user)
  res.json(rows.map((o) => shapeOrder(o, v)))
}))

r.get('/earnings', wrap(async (req, res) => {
  const id = req.rider.id
  const sum = (since) => `coalesce(sum(rider_earning) filter (where status = 'delivered' and delivered_at >= ${since}), 0)::int`
  const t = await one(
    `select ${sum(`date_trunc('day', now())`)} as today, ${sum(`now() - interval '7 days'`)} as week, ${sum(`date_trunc('month', now())`)} as month, ${sum(`'-infinity'::timestamptz`)} as total,
            count(*) filter (where status = 'delivered')::int as jobs, count(*) filter (where status = any($2::text[]))::int as active
       from orders where rider_id = $1`, [id, RIDER_ACTIVE])
  const u = await one('select wallet_balance from users where id = $1', [req.user.id])
  const cash = await q(`select order_id, amount, status, created_at from rider_cash where user_id = $1 order by id desc limit 30`, [req.user.id])
  const recent = await q(`select id, leg, category_id, delivered_at, rider_earning as earning, cash_collected from orders where rider_id = $1 and status = 'delivered' order by delivered_at desc limit 20`, [id])
  const ledger = await q('select id, kind, amount, balance_after, order_id, note, created_at from ledger where user_id = $1 order by id desc limit 30', [req.user.id])
  res.json({ balance: u.walletBalance, ...t, cashOwing: cash.filter((c) => c.status === 'owing').reduce((a, c) => a + c.amount, 0), cash, recent, ledger, tier: req.rider.tier })
}))

export default r
