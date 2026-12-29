import { Router } from 'express'
import { z } from 'zod'
import { q, one, tx } from '../db.js'
import { wrap, parse, notFound, invalid, conflict, forbidden } from '../lib/errors.js'
import { requireAuth } from '../middleware/auth.js'
import { getSettings } from '../settings.js'
import { quote, modesForKm, roadKmS } from '../lib/pricing.js'
import { resolveWhen } from '../lib/schedule.js'
import { orderCode, handoverCode } from '../lib/ids.js'
import { normalizePhone } from '../lib/phone.js'
import { audit } from '../lib/audit.js'
import { collectModeFor, confirmShopPayment } from '../lib/payflow.js'
import { notify } from '../lib/notify.js'
import { randomInt } from 'node:crypto'
import {
  loadOrder, listOrders, orderEvents, shapeOrder, viewerOf, accessOrder, getMyProvider, placeOrder, payNewOrder, cancelOrder, createReturnLeg,
  providerAccept, providerReject, providerReady, providerStart, serviceComplete, riderProgress, emitUpdate, ACTIVE,
} from '../lib/orderFlow.js'

export const mount = '/orders'
const r = Router()
r.use(requireAuth)

const num = (min, max) => z.coerce.number().min(min).max(max)
const place = z.object({
  name: z.string().trim().max(120).optional().default(''), lat: num(-90, 90), lng: num(-180, 180),
  landmark: z.string().trim().max(200).optional(), areaId: z.string().max(60).optional(),
}).passthrough()
const createSchema = z.object({
  catId: z.string().min(1).max(60), providerId: z.string().uuid().optional(),
  customShop: z.object({ name: z.string().trim().min(1).max(120), lat: num(-90, 90).optional(), lng: num(-180, 180).optional(), areaId: z.string().max(60).optional() }).optional(),
  pickup: place.optional(), dropoff: place, mode: z.string().min(1).max(30),
  lines: z.array(z.object({
    itemId: z.string().uuid().optional(), name: z.string().trim().min(1).max(160),
    qty: z.coerce.number().int().min(1).max(999).default(1), price: z.coerce.number().int().min(0).max(1_000_000).default(0),
  })).max(60).default([]),
  extras: z.array(z.object({ id: z.string().max(60).optional(), name: z.string().trim().min(1).max(120), qty: z.coerce.number().int().min(1).max(99).default(1), price: z.coerce.number().int().min(0).max(200_000).default(0) })).max(30).default([]),
  notes: z.string().trim().max(1000).optional(), rideNotes: z.string().trim().max(500).optional(), subs: z.string().trim().max(60).optional(),
  when: z.union([z.string().max(30), z.object({ day: z.string().max(30).default('asap'), slot: z.string().max(30).optional(), date: z.string().max(10).optional(), from: z.string().max(5).optional(), to: z.string().max(5).optional() })]).default('asap'),
  stops: z.array(z.object({
    kind: z.enum(['collect', 'buy', 'deliver', 'task']), name: z.string().trim().min(2, 'Name each stop').max(120), lat: num(-90, 90), lng: num(-180, 180),
    areaId: z.string().max(60).optional(), landmark: z.string().trim().max(200).optional(), instructions: z.string().trim().max(400).optional(),
    budget: z.coerce.number().int().min(0).max(200_000).default(0), contactName: z.string().trim().max(80).optional(), contactPhone: z.string().trim().max(20).optional(),
  })).min(2, 'Add at least two stops').max(6, 'Up to 6 stops').optional(),
  rush: z.boolean().default(false),
  payMethod: z.enum(['mpesa', 'cash', 'wallet']), phone: z.string().optional(), mpesaCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{10}$/, 'M-Pesa codes are 10 letters/digits').optional(),
  laundry: z.object({ speed: z.enum(['standard', 'express']).default('standard'), returnMode: z.enum(['auto', 'later', 'self']).default('auto'), returnTo: place.optional() }).optional(),
})

r.post('/', wrap(async (req, res) => {
  const b = parse(createSchema, req.body)
  const s = await getSettings()
  if (b.payMethod === 'cash' && !s.flags.cashOnDelivery) throw invalid('Cash on delivery is not available right now', { payMethod: 'Unavailable' })
  if (b.payMethod === 'wallet' && !s.flags.walletEnabled) throw invalid('Wallet payments are not available right now', { payMethod: 'Unavailable' })
  let phone = null
  if (b.phone) { phone = normalizePhone(b.phone); if (!phone) throw invalid('Enter a valid M-Pesa number', { phone: 'Invalid phone' }) }

  const cat = await one('select id, kind, flow_type, provider_types from categories where id = $1 and active', [b.catId])
  if (!cat) throw invalid('Unknown category', { catId: 'Unknown category' })
  const multi = cat.flowType === 'multi'
  if (multi && !b.stops) throw invalid('Add the stops for this errand', { stops: 'Required' })
  if (!multi) b.stops = undefined
  else { b.providerId = undefined; b.pickup = b.stops[0]; b.dropoff = b.stops[b.stops.length - 1]; b.lines = []; b.extras = [] }
  const when = resolveWhen(b.when, s)
  if (!s.modes[b.mode]) throw invalid('Unknown travel mode', { mode: 'Unknown mode' })
  const isService = cat.kind === 'service'
  const isLaundry = cat.id === 'laundry'

  let provider = null
  if (b.providerId) {
    provider = await one(`select * from providers where id = $1`, [b.providerId])
    if (!provider || provider.status !== 'approved' || ['rider', 'mover'].includes(provider.type)) throw invalid('That provider is not available', { providerId: 'Provider not available' })
    if (!provider.acceptingOrders) throw invalid(`${provider.businessName} is not taking orders right now`, { providerId: 'Closed' })
    if (provider.userId === req.user.id) throw invalid('You cannot order from your own business', { providerId: 'Not allowed' })
    if (cat.providerTypes.length && !cat.providerTypes.includes(provider.type)) throw invalid('That provider does not serve this category', { providerId: 'Wrong category' })
  }
  if (isService && (!provider || provider.lat == null)) throw invalid('Choose a provider for this service', { providerId: 'Required' })
  if (!b.providerId && !isService && !b.customShop && !b.pickup) throw invalid('Where should we collect from?', { pickup: 'Required' })

  // pickup/dropoff
  let pickup = b.pickup
  if (isService) pickup = { name: provider.businessName, lat: provider.lat, lng: provider.lng }
  if (!pickup && b.customShop?.lat != null) pickup = { name: b.customShop.name, lat: b.customShop.lat, lng: b.customShop.lng, areaId: b.customShop.areaId }
  if (!pickup && provider?.lat != null) pickup = { name: provider.businessName, lat: provider.lat, lng: provider.lng, areaId: provider.areaId }
  if (!pickup) throw invalid('Where should we collect from?', { pickup: 'Required' })
  const dropoff = b.dropoff

  // lines: catalogue prices are authoritative; free-text lines (no itemId) carry the customer's own estimate (a held budget)
  const ids = [...new Set(b.lines.filter((l) => l.itemId).map((l) => l.itemId))]
  const items = ids.length ? await q('select id, provider_id, name, price, available from provider_items where id = any($1::uuid[])', [ids]) : []
  const byId = new Map(items.map((i) => [i.id, i]))
  const lines = b.lines.map((l) => {
    if (!l.itemId) return { name: l.name, qty: l.qty, price: l.price }
    const it = byId.get(l.itemId)
    if (!it || !provider || it.providerId !== provider.id || !it.available) throw invalid(`"${l.name}" is not available from this provider`, { lines: 'Item unavailable' })
    return { itemId: it.id, name: it.name, qty: l.qty, price: it.price != null ? it.price : l.price }
  })
  const extras = b.extras.map((e) => ({ id: e.id, name: e.name, qty: e.qty, price: e.price }))
  let itemsTotal = lines.reduce((a, l) => a + l.qty * l.price, 0) + extras.reduce((a, e) => a + e.qty * e.price, 0) + (b.stops || []).reduce((a, x) => a + x.budget, 0)
  if (itemsTotal > 5_000_000) throw invalid('Order value is too large', { lines: 'Too large' })
  if (isService && !itemsTotal) throw invalid('Pick at least one service', { lines: 'Required' })

  const express = isLaundry && b.laundry?.speed === 'express'
  if (express) itemsTotal = Math.round(itemsTotal * s.orders.expressMultiplier)
  const from = isService ? { lat: provider.lat, lng: provider.lng } : { lat: pickup.lat, lng: pickup.lng }
  const path = b.stops || [from, dropoff]
  const km = +path.slice(1).reduce((a, p, i) => a + roadKmS(path[i], p, s), 0).toFixed(1)
  if (km > s.modes[b.mode].maxKm) {
    throw invalid(`${s.modes[b.mode].label} only covers up to ${s.modes[b.mode].maxKm} km`, { mode: `Too far for ${s.modes[b.mode].label}`, availableModes: modesForKm(km, s).map((m) => m.id).join(',') })
  }
  const base = isService ? { kind: 'service', servicePrice: itemsTotal, budget: 0 }
    : isLaundry ? { kind: 'errand', servicePrice: itemsTotal, budget: 0 } : { kind: 'errand', servicePrice: 0, budget: itemsTotal }
  const qt = { ...quote({ ...base, mode: b.mode, from, to: dropoff, provider: provider && { lat: provider.lat, lng: provider.lng }, rush: b.rush, km, now: when.fromAt || new Date(), stops: b.stops?.length || 0, items: { count: lines.reduce((n, l) => n + l.qty, 0) + extras.reduce((n, e) => n + e.qty, 0), catId: cat.id } }, s), express }
  const shop = provider ? { id: provider.id, name: provider.businessName, areaId: provider.areaId, lat: provider.lat, lng: provider.lng, custom: false }
    : b.customShop ? { ...b.customShop, custom: true } : null
  // direct payment: the shop collects the goods money on its own paybill/till; the platform only charges delivery + service fee
  const direct = !!provider && !isService && !isLaundry && (qt.budget || 0) > 0 && collectModeFor(provider, s) === 'direct'
  const total = direct ? qt.total - qt.budget : qt.total
  if (b.payMethod === 'cash' && s.orders.maxCashOrder > 0 && total > s.orders.maxCashOrder) throw invalid(`Cash is accepted up to KES ${s.orders.maxCashOrder}. Please pay with M-Pesa.`, { payMethod: 'Over the cash limit' })
  const stops = b.stops ? b.stops.map((x, i) => ({ ...x, id: i, doneAt: null, spent: null, receiptUrl: null })) : null
  const pickupCode = String(randomInt(1000, 10000))
  const laundry = isLaundry ? { speed: b.laundry?.speed || 'standard', returnMode: b.laundry?.returnMode || 'auto', returnTo: b.laundry?.returnTo || pickup, stage: 'pickup', readyAt: null, returnOrderId: null } : null

  let id
  for (let i = 0; i < 4 && !id; i++) {
    const code = orderCode()
    try {
      await tx(async (t) => {
        await t.one(
          `insert into orders(id, customer_id, category_id, provider_id, mode, status, shop, pickup, dropoff, lines, extras, items_total, notes, ride_notes, subs,
             when_day, when_slot, rush, quote, total, pay_method, pay_status, handover_code, laundry, route_km, payment_mode, items_paid_to, direct_items, pickup_code, mpesa_code, direct_paid_at, scheduled_from, scheduled_to, stops)
           values ($1,$2,$3,$4,$5,'pending_payment',$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,$11,$12,$13,$14,$15,$16,$17,$18::jsonb,$19,$20,'pending',$21,$22::jsonb,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32::jsonb) returning id`,
          [code, req.user.id, cat.id, provider?.id || null, b.mode, JSON.stringify(shop), JSON.stringify(pickup), JSON.stringify(dropoff), JSON.stringify(lines), JSON.stringify(extras),
            itemsTotal, b.notes || null, b.rideNotes || null, b.subs || null, when.day, when.slot || null, b.rush, JSON.stringify(qt), total, b.payMethod, handoverCode(),
            laundry ? JSON.stringify(laundry) : null, qt.km, direct ? 'direct' : 'platform', direct ? 'shop' : 'platform', direct ? qt.budget : 0, pickupCode, direct ? b.mpesaCode || null : null, direct && b.mpesaCode ? new Date() : null, when.fromAt, when.toAt, stops ? JSON.stringify(stops) : null])
        await t.one(`insert into order_events(order_id, status, actor_id, note) values ($1,'pending_payment',$2,'Order created') returning id`, [code, req.user.id])
      })
      id = code
    } catch (e) { if (!(e.code === '23505' && e.constraint === 'orders_pkey')) throw e }
  }
  if (!id) throw conflict('Could not create the order, please try again')

  const pay = await payNewOrder(id, { method: b.payMethod, userId: req.user.id, phone, total })
  await audit(req, 'order.create', 'order', id, { total, payMethod: b.payMethod, paymentMode: direct ? 'direct' : 'platform' })
  const o = await loadOrder(id)
  res.status(201).json({ ...shapeOrder(o, viewerOf(req.user), await orderEvents(id)), payment: pay.payment ? { id: pay.payment.id, status: pay.payment.status, amount: pay.payment.amount, phone: pay.payment.phone } : null, paymentError: pay.error || null })
}))

// "tell me when the rider is N metres away" (0 = off)
r.patch('/:id/alerts', wrap(async (req, res) => {
  const b = parse(z.object({ radiusM: z.coerce.number().int().min(0).max(10000) }), req.body)
  const { order } = await accessOrder(req.user, req.params.id)
  if (order.customerId !== req.user.id) throw forbidden('Only the customer can change alerts')
  await one(`update orders set alert_radius_m = $2, alerts = alerts - 'near' where id = $1 returning id`, [order.id, b.radiusM])
  res.json({ ok: true, radiusM: b.radiusM })
}))

// ---- customer lists ----
r.get('/', wrap(async (req, res) => {
  const f = parse(z.object({ status: z.enum(['active', 'past', 'all']).default('all'), limit: z.coerce.number().int().min(1).max(50).default(20), offset: z.coerce.number().int().min(0).default(0) }), req.query)
  const w = f.status === 'active' ? `and o.status = any($2::text[])` : f.status === 'past' ? `and o.status in ('delivered','cancelled')` : ''
  const rows = await listOrders(`o.customer_id = $1 ${w}`, f.status === 'active' ? [req.user.id, [...ACTIVE, 'pending_payment']] : [req.user.id], f)
  const v = viewerOf(req.user)
  res.json(rows.map((o) => shapeOrder(o, v)))
}))

r.get('/:id', wrap(async (req, res) => {
  const { order, viewer } = await accessOrder(req.user, req.params.id)
  const out = shapeOrder(order, viewer, await orderEvents(order.id))
  if (order.laundry?.returnOrderId && (viewer.userId === order.customerId || viewer.admin)) out.returnOrder = shapeOrder(await loadOrder(order.laundry.returnOrderId), viewer)
  res.json(out)
}))

// ---- customer actions ----
r.post('/:id/cancel', wrap(async (req, res) => {
  const { reason } = parse(z.object({ reason: z.string().trim().max(200).optional() }), req.body)
  const { order, viewer } = await accessOrder(req.user, req.params.id)
  const isCustomer = order.customerId === req.user.id
  if (!isCustomer && !viewer.admin) throw forbidden('Only the customer can cancel')
  if (isCustomer && !viewer.admin) {
    const s = await getSettings()
    if (['assigned', 'picked_up', 'on_the_way'].includes(order.status)) throw conflict('A rider is already on this order - please contact support to cancel')
    if (['accepted', 'ready'].includes(order.status) && Date.now() - new Date(order.acceptedAt || order.createdAt).getTime() > s.orders.cancelWindowMinutes * 60_000) {
      throw conflict(`The ${s.orders.cancelWindowMinutes}-minute cancellation window has passed - please contact support`)
    }
  }
  await cancelOrder(order, { actor: req.user, reason: reason || (isCustomer ? 'Cancelled by customer' : 'Cancelled by admin'), force: viewer.admin })
  await audit(req, 'order.cancel', 'order', order.id, { reason })
  const { order: fresh } = await accessOrder(req.user, order.id)
  res.json(shapeOrder(fresh, viewer, await orderEvents(order.id)))
}))

r.post('/:id/review', wrap(async (req, res) => {
  const b = parse(z.object({
    rating: z.coerce.number().int().min(1).max(5), comment: z.string().trim().max(600).optional(),
    riderRating: z.coerce.number().int().min(1).max(5).optional(), riderComment: z.string().trim().max(600).optional(),
  }), req.body)
  const { order } = await accessOrder(req.user, req.params.id)
  if (order.customerId !== req.user.id) throw forbidden('Only the customer can review')
  if (order.status !== 'delivered') throw conflict('You can review an order once it is delivered')
  const targets = [] // [targetType, providerId, rating, comment]
  if (order.providerId && order.leg === 'out') {
    targets.push(['provider', order.providerId, b.rating, b.comment])
    if (order.riderId && b.riderRating) targets.push(['rider', order.riderId, b.riderRating, b.riderComment])
  } else if (order.riderId) targets.push(['rider', order.riderId, b.riderRating || b.rating, b.riderComment || b.comment])
  else throw conflict('Nothing to review on this order')
  await tx(async (t) => {
    for (const [type, pid, rating, comment] of targets) {
      await t.one('insert into reviews(order_id, author_id, target_type, provider_id, rating, comment) values ($1,$2,$3,$4,$5,$6) returning id', [order.id, req.user.id, type, pid, rating, comment || null])
      await t.exec(
        `update providers p set rating_count = a.c, rating_avg = round(a.avg::numeric, 2)
           from (select count(*)::int as c, avg(rating) as avg from reviews where provider_id = $1 and status = 'visible') a where p.id = $1`, [pid])
    }
  })
  res.status(201).json({ ok: true, reviewed: targets.map((t) => t[0]) })
}))

const returnSchema = z.object({ returnTo: place.optional(), payMethod: z.enum(['mpesa', 'cash', 'wallet']).optional(), phone: z.string().optional() })
r.post('/:id/return', wrap(async (req, res) => {
  const b = parse(returnSchema, req.body)
  const { order } = await accessOrder(req.user, req.params.id)
  if (order.customerId !== req.user.id) throw forbidden('Only the customer can arrange the return')
  let phone
  if (b.phone) { phone = normalizePhone(b.phone); if (!phone) throw invalid('Enter a valid M-Pesa number', { phone: 'Invalid phone' }) }
  const ret = await createReturnLeg(order, { returnTo: b.returnTo, actor: req.user, payMethod: b.payMethod, phone })
  res.status(201).json(shapeOrder(ret, viewerOf(req.user), await orderEvents(ret.id)))
}))

// ---- provider actions on an order (also reachable under /provider/orders/:id/...) ----
export async function providerOrder(req) {
  const prov = await getMyProvider(req.user.id)
  if (!prov) throw forbidden('You do not have a provider account')
  const o = await loadOrder(String(req.params.id).toUpperCase())
  if (!o || o.providerId !== prov.id) throw notFound('Order not found')
  if (prov.status !== 'approved') throw forbidden('Your provider account is not approved yet')
  return { prov, o }
}
const providerAct = (fn) => wrap(async (req, res) => {
  const { o } = await providerOrder(req)
  await fn(o, req)
  const fresh = await loadOrder(o.id)
  res.json(shapeOrder(fresh, viewerOf(req.user), await orderEvents(o.id)))
})
r.post('/:id/accept', providerAct((o, req) => providerAccept(o, req.user)))
r.post('/:id/reject', providerAct((o, req) => providerReject(o, req.user, parse(z.object({ reason: z.string().trim().max(200).optional() }), req.body).reason)))
r.post('/:id/ready', providerAct((o, req) => providerReady(o, req.user)))
r.post('/:id/start', providerAct((o, req) => providerStart(o, req.user)))
r.post('/:id/confirm-payment', providerAct((o, req) => confirmShopPayment(o, req.user, parse(z.object({ mpesaCode: z.string().trim().toUpperCase().optional() }), req.body))))

// customer: "I have paid the shop directly" with the M-Pesa confirmation code
r.post('/:id/direct-paid', wrap(async (req, res) => {
  const b = parse(z.object({ mpesaCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{10}$/, 'M-Pesa codes are 10 letters/digits') }), req.body)
  const { order, viewer } = await accessOrder(req.user, req.params.id)
  if (order.customerId !== req.user.id) throw forbidden('Only the customer can do this')
  if (order.paymentMode !== 'direct') throw conflict('This order is paid through Shughuli')
  if (['cancelled', 'delivered'].includes(order.status)) throw conflict('This order is already ' + order.status)
  if (order.shopPaymentConfirmedAt) throw conflict('The shop already confirmed your payment')
  await one(`update orders set mpesa_code = $2, direct_paid_at = now(), updated_at = now() where id = $1 returning id`, [order.id, b.mpesaCode])
  if (order.providerUserId) await notify(order.providerUserId, { type: 'payment', title: `Customer paid you directly (${order.id})`, body: `M-Pesa code ${b.mpesaCode}. Confirm once you see the money.`, data: { orderId: order.id } })
  await emitUpdate(order.id, { silent: true })
  res.json(shapeOrder(await loadOrder(order.id), viewer, await orderEvents(order.id)))
}))

// ---- delivery with handover code: assigned rider, or the provider for at-customer services ----
r.post('/:id/deliver', wrap(async (req, res) => {
  const b = parse(z.object({ code: z.string().trim().max(10).optional(), lat: num(-90, 90).optional(), lng: num(-180, 180).optional(), proofUrl: z.string().max(500).optional() }), req.body)
  const o = await loadOrder(String(req.params.id).toUpperCase())
  if (!o) throw notFound('Order not found')
  if (o.riderUserId === req.user.id) {
    const rider = await getMyProvider(req.user.id)
    await riderProgress(o, { ...rider, userId: req.user.id }, 'delivered', b)
  } else if (o.providerUserId === req.user.id && o.catKind === 'service') {
    await serviceComplete(o, req.user, b)
  } else throw forbidden('Only the assigned rider can complete this delivery')
  res.json(shapeOrder(await loadOrder(o.id), viewerOf(req.user), await orderEvents(o.id)))
}))

export default r
