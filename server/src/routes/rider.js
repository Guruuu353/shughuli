import { Router } from 'express'
import { z } from 'zod'
import { q, one, exec } from '../db.js'
import { wrap, parse, forbidden, invalid, conflict, notFound } from '../lib/errors.js'
import { requireAuth } from '../middleware/auth.js'
import { rt } from '../lib/realtime.js'
import { getSettings } from '../settings.js'
import { normalizePhone } from '../lib/phone.js'
import { audit } from '../lib/audit.js'
import { notify } from '../lib/notify.js'
import { cleanVehicles, activeFrom } from '../lib/vehicles.js'
import { availableBalance, createPayout, confirmShopPayment } from '../lib/payflow.js'
import {
  getMyProvider, openJobs, riderAccept, riderRelease, riderProgress, pingFromUser, listOrders, loadOrder, orderEvents, shapeOrder, viewerOf,
  RIDER_ACTIVE, recordPing, completeStop,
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

const status = (req, p) => ({ vehicle: p.vehicle, vehicles: p.vehicles, activeVehicleId: p.activeVehicleId, online: p.online, locationConsent: req.user.locationConsent, type: p.type, tier: p.tier, rating: p.ratingAvg, jobsDone: p.jobsDone, lastPingAt: p.lastPingAt })
r.get('/me', wrap(async (req, res) => {
  const p = await one('select * from providers where id = $1', [req.rider.id])
  const active = await one('select count(*)::int as n from orders where rider_id = $1 and status = any($2::text[])', [p.id, RIDER_ACTIVE])
  res.json({ ...status(req, p), activeJobs: active.n })
}))

// Going online needs location consent (stored on the user). Pass locationConsent:true to grant it in the same call.
r.post('/online', wrap(async (req, res) => {
  const b = parse(z.object({ online: z.boolean(), vehicleId: z.string().max(40).optional(), locationConsent: z.boolean().optional(), lat: num(-90, 90).optional(), lng: num(-180, 180).optional(), accuracy: num(0, 100000).optional() }), req.body)
  let consent = req.user.locationConsent
  if (b.online) {
    if (!consent && b.locationConsent !== true) throw invalid('Allow location sharing to go online - customers and dispatch need it', { locationConsent: 'Required' })
    if (!consent) { await exec('update users set location_consent = true, updated_at = now() where id = $1', [req.user.id]); consent = true }
  }
  let veh = null
  const list = Array.isArray(req.rider.vehicles) ? req.rider.vehicles : []
  if (b.online && list.length) {
    veh = list.find((v) => v.id === (b.vehicleId || req.rider.activeVehicleId)) || (b.vehicleId ? null : list[0])
    if (!veh) throw invalid('Choose one of your registered vehicles', { vehicleId: 'Unknown vehicle' })
  }
  let p = await one('update providers set online = $2, updated_at = now() where id = $1 returning *', [req.rider.id, b.online])
  if (veh) p = await one('update providers set vehicle = $2::jsonb, active_vehicle_id = $3 where id = $1 returning *', [p.id, JSON.stringify({ ...(p.vehicle || {}), ...activeFrom(veh) }), veh.id])
  if (b.online && !req.rider.online) {
    await exec('update providers set online_since = now() where id = $1', [p.id])
    await exec('insert into rider_sessions(provider_id, vehicle) values ($1,$2::jsonb)', [p.id, JSON.stringify(p.vehicle || {})])
  }
  if (!b.online) await exec('update rider_sessions set ended_at = now() where provider_id = $1 and ended_at is null', [p.id])
  if (b.online && b.lat != null && b.lng != null) await recordPing(p, { lat: b.lat, lng: b.lng, accuracy: b.accuracy ?? null })
  rt.admin('rider:online', { riderId: p.id, online: p.online })
  const fresh = await one('select last_lat, last_lng from providers where id = $1', [p.id])
  res.json({ ...status({ user: { locationConsent: consent } }, p), hasPosition: fresh.lastLat != null })
}))

// ---- vehicles ----
const vSchema = z.object({ mode: z.string().max(20), plate: z.string().max(20).optional(), makeModel: z.string().max(80).optional(), color: z.string().max(30).optional(), licenceNo: z.string().max(40).optional(),
  insuranceExpiry: z.string().max(10).optional().nullable(), capacityKg: z.union([z.coerce.number(), z.literal('')]).optional().nullable(), photoUrl: z.string().max(500).optional().nullable() })
const saveVehicles = async (req, list) => {
  const clean = cleanVehicles(list, req.rider.type, await getSettings(), { requireLicence: false })
  if (!clean.length) throw invalid('Keep at least one vehicle', { vehicles: 'Required' })
  const act = clean.find((v) => v.id === req.rider.activeVehicleId) || clean[0]
  const row = await one('update providers set vehicles = $2::jsonb, active_vehicle_id = $3, vehicle = $4::jsonb, updated_at = now() where id = $1 returning vehicles, active_vehicle_id, vehicle', [req.rider.id, JSON.stringify(clean), act.id, JSON.stringify({ ...(req.rider.vehicle || {}), ...activeFrom(act) })])
  return { vehicles: row.vehicles, activeVehicleId: row.activeVehicleId, vehicle: row.vehicle }
}
r.get('/vehicles', wrap(async (req, res) => res.json({ vehicles: req.rider.vehicles || [], activeVehicleId: req.rider.activeVehicleId, vehicle: req.rider.vehicle })))
r.post('/vehicles', wrap(async (req, res) => {
  const v = parse(vSchema, req.body)
  const cur = req.rider.vehicles || []
  if (cur.length >= 10) throw conflict('Vehicle limit reached')
  res.status(201).json(await saveVehicles(req, [...cur, v]))
}))
r.patch('/vehicles/:vid', wrap(async (req, res) => {
  const v = parse(vSchema.partial(), req.body)
  const cur = req.rider.vehicles || []
  if (!cur.find((x) => x.id === req.params.vid)) throw notFound('Vehicle not found')
  res.json(await saveVehicles(req, cur.map((x) => (x.id === req.params.vid ? { ...x, ...v } : x))))
}))
r.delete('/vehicles/:vid', wrap(async (req, res) => {
  const cur = req.rider.vehicles || []
  if (!cur.find((x) => x.id === req.params.vid)) throw notFound('Vehicle not found')
  if (req.rider.online && req.rider.activeVehicleId === req.params.vid) throw conflict('Go offline before removing the vehicle you are using')
  res.json(await saveVehicles(req, cur.filter((x) => x.id !== req.params.vid)))
}))
// switch the active vehicle (jobs are matched to its mode)
r.post('/vehicle', wrap(async (req, res) => {
  const { vehicleId } = parse(z.object({ vehicleId: z.string().max(40) }), req.body)
  const v = (req.rider.vehicles || []).find((x) => x.id === vehicleId)
  if (!v) throw notFound('Vehicle not found')
  const busy = await one(`select count(*)::int as n from orders where rider_id = $1 and status = any($2::text[])`, [req.rider.id, RIDER_ACTIVE])
  if (busy.n) throw conflict('Finish your current jobs before changing vehicle')
  const row = await one('update providers set vehicle = $2::jsonb, active_vehicle_id = $3, updated_at = now() where id = $1 returning vehicle, active_vehicle_id', [req.rider.id, JSON.stringify({ ...(req.rider.vehicle || {}), ...activeFrom(v) }), v.id])
  res.json({ vehicle: row.vehicle, activeVehicleId: row.activeVehicleId })
}))

// ---- pay ----
r.post('/payouts/request', wrap(async (req, res) => {
  const b = parse(z.object({ amount: z.coerce.number().int().min(1).optional() }), req.body)
  const s = await getSettings()
  const { available } = await availableBalance(req.user.id)
  const amount = b.amount ?? available
  if (amount < s.payments.payout.minRider) throw invalid(`Minimum payout is KES ${s.payments.payout.minRider}`, { amount: `Min ${s.payments.payout.minRider}` })
  if (amount > available) throw conflict(`Only KES ${available} is available to withdraw`)
  const phone = normalizePhone(req.rider.payout?.phone || req.rider.phone)
  if (!phone) throw invalid('Add an M-Pesa payout number in your profile', { method: 'Required' })
  const po = await createPayout({ userId: req.user.id, providerId: req.rider.id, amount, method: { method: 'mpesa', ...(req.rider.payout || {}), phone } })
  await audit(req, 'payout.request', 'payout', po.id, { amount })
  for (const a of await q(`select id from users where 'admin' = any(roles) and status = 'active'`)) await notify(a.id, { type: 'admin', title: 'Payout requested', body: `KES ${amount} from ${req.rider.businessName}`, data: { payoutId: po.id } })
  rt.admin('payout:requested', { id: po.id, amount })
  res.status(201).json(po)
}))
r.post('/orders/:id/confirm-payment', wrap(async (req, res) => {
  const s = await getSettings()
  if (!s.payments.collection.riderMayConfirmDirect) throw forbidden('Only the shop can confirm direct payments')
  const o = await loadOrder(String(req.params.id).toUpperCase())
  if (!o || o.riderId !== req.rider.id) throw notFound('Job not found')
  await confirmShopPayment(o, req.user, parse(z.object({ mpesaCode: z.string().trim().toUpperCase().optional() }), req.body))
  res.json(shapeOrder(await loadOrder(o.id), viewerOf(req.user), await orderEvents(o.id)))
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
    status: z.enum(['picked_up', 'on_the_way', 'delivered']), goodsReceived: z.boolean().optional(), code: z.string().trim().max(10).optional(),
    actualItemsTotal: z.coerce.number().int().min(0).max(5_000_000).optional(), receiptUrl: z.string().max(500).optional(), proofUrl: z.string().max(500).optional(),
    lat: num(-90, 90).optional(), lng: num(-180, 180).optional(),
  }), req.body)
  const o = await loadOrder(String(req.params.id).toUpperCase())
  if (!o || o.riderId !== req.rider.id) throw notFound('Job not found')
  const out = await riderProgress(o, req.rider, b.status, b)
  res.json(shapeOrder(out, viewerOf(req.user), await orderEvents(o.id)))
}))

r.post('/orders/:id/stops/:idx', wrap(async (req, res) => {
  const b = parse(z.object({ spent: z.coerce.number().int().min(0).max(1_000_000).optional(), receiptUrl: z.string().max(500).optional(), lat: num(-90, 90).optional(), lng: num(-180, 180).optional() }), req.body)
  const o = await loadOrder(String(req.params.id).toUpperCase())
  if (!o || o.riderId !== req.rider.id) throw notFound('Job not found')
  const out = await completeStop(o, req.rider, Number(req.params.idx), b)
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
  const av = await availableBalance(req.user.id)
  const ps = await getSettings()
  const payouts = await q('select id, amount, status, source, requested_at, processed_at, mpesa_ref from payouts where user_id = $1 order by requested_at desc limit 20', [req.user.id])
  res.json({ balance: u.walletBalance, held: av.held, available: av.available, payoutMode: ps.payments.payout.rider, minPayout: ps.payments.payout.minRider, payouts, ...t, cashOwing: cash.filter((c) => c.status === 'owing').reduce((a, c) => a + c.amount, 0), cash, recent, ledger, tier: req.rider.tier })
}))

export default r
