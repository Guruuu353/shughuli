import { tx, q, one, exec } from '../db.js'
import { sendPush } from './push.js'
import { getSettings } from '../settings.js'
import { rt } from './realtime.js'
import { notify } from './notify.js'
import { sqlDistKm } from './geo.js'
import { quote, modesForKm, roadKmS } from './pricing.js'
import { orderCode, handoverCode } from './ids.js'
import { AppError, conflict, forbidden, notFound, invalid } from './errors.js'
import { initiateStk } from './mpesa.js'
import { releaseItems, autoPayout } from './payflow.js'
import { urgencyOf, windowText } from './schedule.js'
import { haversine } from './geo.js'

// Order state machine, money movements and dispatch. Used by routes/orders|provider|rider|payments and realtime/orders.
// placed -> accepted -> ready -> assigned -> picked_up -> on_the_way -> delivered | cancelled   (pending_payment before placed)
export const ACTIVE = ['placed', 'accepted', 'ready', 'assigned', 'picked_up', 'on_the_way']
export const RIDER_ACTIVE = ['assigned', 'picked_up', 'on_the_way']
export const HEAVY_MODES = ['pickup', 'canter']
const TS = { accepted: 'accepted_at', ready: 'ready_at', assigned: 'assigned_at', picked_up: 'picked_at', on_the_way: 'enroute_at', delivered: 'delivered_at', cancelled: 'cancelled_at' }
const kes = (n) => 'KES ' + Number(n || 0).toLocaleString('en-KE')
const pct = (s, tier) => Number(s.commission?.[tier] ?? s.commission?.starter ?? 15)

// ---------- wallet ----------
// Move money on a user's wallet and write the ledger row. Returns new balance, or null if a debit would overdraw.
export async function walletMove(run, userId, amount, { kind, orderId = null, paymentId = null, note = null, allowNegative = false }) {
  const guard = amount < 0 && !allowNegative ? 'and wallet_balance + $2 >= 0' : ''
  const u = await run.one(`update users set wallet_balance = wallet_balance + $2 where id = $1 ${guard} returning wallet_balance`, [userId, amount])
  if (!u) return null
  await run.one('insert into ledger(user_id, kind, amount, balance_after, order_id, payment_id, note) values ($1,$2,$3,$4,$5,$6,$7) returning id',
    [userId, kind, amount, u.walletBalance, orderId, paymentId, note])
  return u.walletBalance
}

// ---------- loading / shaping ----------
const ORDER_SELECT = `
  select o.*, cat.kind as cat_kind, cat.name as cat_name, cat.flow_type,
    p.business_name as provider_name, p.phone as provider_phone, p.user_id as provider_user_id, p.logo_url as provider_logo, p.payment as provider_payment, p.lat as provider_lat, p.lng as provider_lng,
    r.user_id as rider_user_id, r.last_lat as rider_lat, r.last_lng as rider_lng, r.vehicle as rider_vehicle, r.rating_avg as rider_rating, r.type as rider_type,
    ru.name as rider_name, ru.phone as rider_phone, cu.alert_radius_m as user_alert_radius_m, cu.name as customer_name, cu.phone as customer_phone
  from orders o
  join categories cat on cat.id = o.category_id
  join users cu on cu.id = o.customer_id
  left join providers p on p.id = o.provider_id
  left join providers r on r.id = o.rider_id
  left join users ru on ru.id = r.user_id`

export const loadOrder = (id, run = { one }) => run.one(`${ORDER_SELECT} where o.id = $1`, [id])
export const listOrders = (where, params, { limit = 30, offset = 0, order = 'o.created_at desc' } = {}) =>
  q(`${ORDER_SELECT} where ${where} order by ${order} limit ${Number(limit) | 0} offset ${Number(offset) | 0}`, params)

export const orderEvents = (id) => q('select status, at, lat, lng, note from order_events where order_id = $1 order by at, id', [id])

export function viewerOf(user) {
  return { userId: user?.id, admin: !!user?.roles?.includes('admin') }
}

export function shapeOrder(o, v = {}, events) {
  const isCustomer = v.userId && v.userId === o.customerId
  const isProvider = v.userId && v.userId === o.providerUserId
  const isRider = v.userId && v.userId === o.riderUserId
  const isAdmin = !!v.admin
  const live = ['assigned', 'picked_up', 'on_the_way'].includes(o.status)
  const out = {
    id: o.id, categoryId: o.categoryId, categoryName: o.catName, kind: o.catKind, leg: o.leg, parentId: o.parentId,
    status: o.status, providerStatus: o.providerStatus, mode: o.mode, shop: o.shop, pickup: o.pickup, dropoff: o.dropoff,
    lines: o.lines, extras: o.extras, itemsTotal: o.itemsTotal, notes: o.notes, rideNotes: o.rideNotes, subs: o.subs,
    when: { day: o.whenDay, slot: o.whenSlot, from: o.scheduledFrom, to: o.scheduledTo }, urgency: urgencyOf(o), stops: o.stops || null, flow: o.flowType, rush: o.rush, quote: o.quote, total: o.total,
    payMethod: o.payMethod, payStatus: o.payStatus, laundry: o.laundry, routeKm: o.routeKm,
    actualItemsTotal: o.actualItemsTotal, receiptUrl: o.receiptUrl, proofUrl: o.proofUrl, cancelReason: o.cancelReason,
    createdAt: o.createdAt, updatedAt: o.updatedAt, acceptedAt: o.acceptedAt, readyAt: o.readyAt, assignedAt: o.assignedAt,
    pickedAt: o.pickedAt, enrouteAt: o.enrouteAt, deliveredAt: o.deliveredAt, cancelledAt: o.cancelledAt,
  }
  Object.assign(out, {
    paymentMode: o.paymentMode, itemsPaidTo: o.itemsPaidTo, shopPaymentConfirmedAt: o.shopPaymentConfirmedAt, directPaidAt: o.directPaidAt, directItems: o.directItems,
    itemsReleasedAt: o.itemsReleasedAt, releasedItems: o.releasedItems, grandTotal: o.total + (o.directItems || 0),
  })
  if (isCustomer || isAdmin || isProvider || isRider) out.mpesaCode = o.mpesaCode
  if ((isCustomer || isAdmin) && o.paymentMode === 'direct') out.directPay = { amount: o.directItems, account: o.id, methods: o.providerPayment?.methods || [], payTo: o.providerName }
  if (isProvider || isAdmin) out.pickupCode = o.pickupCode
  if (o.providerId) out.provider = { id: o.providerId, name: o.providerName, phone: o.providerPhone, logoUrl: o.providerLogo }
  if (o.riderId) {
    const veh = o.vehicleSnap || o.riderVehicle || {}
    out.rider = { id: o.riderId, name: o.riderName, phone: o.riderPhone, rating: o.riderRating, vehicle: { plate: veh.plate, makeModel: veh.makeModel, color: veh.color, modes: veh.modes || (veh.mode ? [veh.mode] : undefined), mode: veh.mode || veh.modes?.[0] } }
    if (live && (isCustomer || isAdmin) && o.riderLat != null) out.rider.position = { lat: o.riderLat, lng: o.riderLng }
  }
  if (isCustomer || isAdmin) out.handoverCode = o.handoverCode
  if (isCustomer || isAdmin) out.alertRadiusM = o.alertRadiusM ?? o.userAlertRadiusM ?? 1000
  if ((isRider && o.riderId) || (isProvider && o.status !== 'placed') || isAdmin) out.customer = { name: o.customerName, phone: o.customerPhone }
  if (isProvider) out.earning = o.providerEarning
  if (isRider) { out.earning = o.riderEarning; out.cashToCollect = o.payMethod === 'cash' ? o.total - cashRefund(o) : 0 }
  if (isAdmin) Object.assign(out, { customerId: o.customerId, riderEarning: o.riderEarning, providerEarning: o.providerEarning, platformFee: o.platformFee, cashCollected: o.cashCollected, codeAttempts: o.codeAttempts })
  if (events) out.events = events
  return out
}
const cashRefund = (o) => (!o.providerId && o.catKind !== 'service' && o.actualItemsTotal != null ? Math.max(0, (o.quote?.budget || 0) - o.actualItemsTotal) : 0)

// Participants may see an order. Returns { order, viewer } or throws 404/403.
export async function accessOrder(user, id) {
  const o = await loadOrder(String(id).toUpperCase())
  if (!o) throw notFound('Order not found')
  const v = viewerOf(user)
  if (!(v.admin || o.customerId === user?.id || o.providerUserId === user?.id || o.riderUserId === user?.id)) throw forbidden()
  return { order: o, viewer: v }
}
export const getMyProvider = (userId, types) =>
  one(`select * from providers where user_id = $1 ${types ? 'and type = any($2::text[])' : ''}`, types ? [userId, types] : [userId])

// ---------- events / notifications ----------
function autoMsgs(o) {
  const who = o.providerName || 'The provider'
  const m = {}
  switch (o.status) {
    case 'placed':
      if (o.providerStatus === 'pending') {
        m.customer = [`Order ${o.id} placed`, `Waiting for ${who} to confirm.`]
        m.provider = [o.scheduledFrom ? `New order ${o.id} for ${windowText(o)}` : `New order ${o.id} · ASAP`, `${kes(o.total)} - ${(o.lines || []).length} item(s). Please accept or reject.`]
      }
      break
    case 'accepted': m.customer = [`${who} accepted order ${o.id}`, 'They are preparing it now.']; break
    case 'ready': if (o.providerId && o.leg === 'out') m.customer = [`Order ${o.id} is ready`, 'Finding a rider near the pickup point.']; break
    case 'assigned':
      m.customer = [`${o.riderName || 'A rider'} is on the way`, `Rider assigned for order ${o.id}.`]
      if (o.providerUserId) m.provider = [`Rider assigned to ${o.id}`, `${o.riderName || 'A rider'} will collect it shortly.`]
      break
    case 'picked_up': m.customer = [`Order ${o.id} picked up`, 'Your rider has the items.']; break
    case 'on_the_way': m.customer = [`Order ${o.id} is on the way`, 'Have your handover code ready.']; break
    case 'delivered':
      m.customer = [`Order ${o.id} delivered`, 'How did it go? Leave a rating.']
      if (o.riderUserId) m.rider = [`Delivered ${o.id}`, `You earned ${kes(o.riderEarning)}.`]
      if (o.providerUserId) m.provider = [`Order ${o.id} completed`, `Your earning: ${kes(o.providerEarning)}.`]
      break
    case 'cancelled':
      m.customer = [`Order ${o.id} cancelled`, o.cancelReason || '']
      if (o.providerUserId) m.provider = [`Order ${o.id} cancelled`, o.cancelReason || '']
      if (o.riderUserId) m.rider = [`Order ${o.id} cancelled`, o.cancelReason || '']
      break
  }
  return m
}

// Broadcast order:update to everyone involved (deduped per socket) and send in-app notifications.
export async function emitUpdate(id, { silent = false, extra = {} } = {}) {
  const o = await loadOrder(id)
  if (!o) return null
  const brief = {
    id: o.id, status: o.status, providerStatus: o.providerStatus, payStatus: o.payStatus, leg: o.leg, parentId: o.parentId,
    riderId: o.riderId, laundry: o.laundry, updatedAt: o.updatedAt,
  }
  const rooms = [`order:${id}`, `user:${o.customerId}`, 'admin']
  if (o.providerUserId) rooms.push(`user:${o.providerUserId}`)
  if (o.riderUserId) rooms.push(`user:${o.riderUserId}`)
  rt.room(rooms, 'order:update', brief)
  if (!silent) {
    const msgs = { ...autoMsgs(o), ...extra }
    const uid = { customer: o.customerId, provider: o.providerUserId, rider: o.riderUserId }
    for (const [aud, m] of Object.entries(msgs)) {
      if (uid[aud] && m) await notify(uid[aud], { type: 'order', title: m[0], body: m[1] || null, data: { orderId: id, status: o.status } })
    }
  }
  return o
}

// Atomic guarded status change + order_events row. Returns the updated row or null if the order was not in a `from` state.
export async function transition(id, { from, to, actor = null, note = null, lat = null, lng = null, set = {}, guard = '', run = { one } }) {
  const sets = ['status = $2', 'updated_at = now()']
  const vals = [id, to, from]
  if (TS[to]) sets.push(`${TS[to]} = now()`)
  for (const [k, v] of Object.entries(set)) {
    const isJson = v !== null && typeof v === 'object'
    vals.push(isJson ? JSON.stringify(v) : v)
    sets.push(`${k} = $${vals.length}${isJson ? '::jsonb' : ''}`)
  }
  const row = await run.one(`update orders set ${sets.join(', ')} where id = $1 and status = any($3::text[]) ${guard ? 'and ' + guard : ''} returning *`, vals)
  if (!row) return null
  await run.one('insert into order_events(order_id, status, lat, lng, actor_id, note) values ($1,$2,$3,$4,$5,$6) returning id', [id, to, lat, lng, actor?.id || actor || null, note])
  return row
}

const need = (row, msg = 'This order cannot be changed right now') => { if (!row) throw conflict(msg); return row }

// ---------- placement ----------
// After payment (or COD / wallet): placed -> provider is asked to accept, or (no provider) straight to dispatch.
export async function placeOrder(id, { payStatus = 'paid', actor = null } = {}) {
  const row = await transition(id, { from: ['pending_payment'], to: 'placed', actor, set: { pay_status: payStatus } })
  if (!row) return null
  const o = await loadOrder(id)
  if (o.providerId && o.leg === 'out') {
    await exec(`update orders set provider_status = 'pending' where id = $1`, [id])
    await emitUpdate(id)
  } else {
    await emitUpdate(id, { silent: true })
    await makeReady(id, { note: o.leg === 'return' ? 'Return leg ready for pickup' : 'Auto-dispatched' })
  }
  return row
}

// placed|accepted -> ready, then offer to riders.
export async function makeReady(id, { actor = null, note = null } = {}) {
  const o0 = await loadOrder(id)
  const row = await transition(id, { from: ['placed', 'accepted'], to: 'ready', actor, note, set: o0?.providerId && o0.leg === 'out' ? { provider_status: 'ready' } : {} })
  if (!row) return null
  await emitUpdate(id)
  await dispatch(await loadOrder(id))
  return row
}

// ---------- provider actions ----------
export async function providerAccept(o, actor) {
  if (o.catKind === 'service' || !o.laundry) {
    need(await transition(o.id, { from: ['placed'], to: 'accepted', actor, guard: `provider_status = 'pending'`, set: { provider_status: 'accepted' } }), 'Order is no longer waiting for acceptance')
    await emitUpdate(o.id)
    return
  }
  need(await transition(o.id, { from: ['placed'], to: 'accepted', actor, guard: `provider_status = 'pending'`, set: { provider_status: 'accepted' } }), 'Order is no longer waiting for acceptance')
  await emitUpdate(o.id)
  await makeReady(o.id, { actor, note: 'Laundry accepted - rider can collect clothes' }) // nothing to prepare before collecting laundry
}

export async function providerReject(o, actor, reason) {
  await cancelOrder(o, { actor, from: ['placed', 'accepted'], reason: reason || 'Rejected by provider', set: { provider_status: 'rejected' } })
}

export async function providerReady(o, actor) {
  if (o.laundry && o.leg === 'out' && o.status === 'delivered') return laundryReady(o, actor)
  if (o.catKind === 'service') throw conflict('Service orders do not use "ready" - start the job instead')
  need(await transition(o.id, { from: ['accepted'], to: 'ready', actor, set: { provider_status: 'ready' } }), 'Accept the order first')
  await emitUpdate(o.id)
  await dispatch(await loadOrder(o.id))
}

// service providers travel themselves: accepted -> on_the_way
export async function providerStart(o, actor) {
  if (o.catKind !== 'service') throw conflict('Only service jobs are started by the provider')
  need(await transition(o.id, { from: ['accepted'], to: 'on_the_way', actor }), 'Accept the order first')
  await emitUpdate(o.id)
}

// ---------- laundry ----------
export async function laundryReady(o, actor) {
  const l = o.laundry || {}
  if (l.stage !== 'at_laundry') throw conflict('Clothes have not arrived at the laundry yet')
  const s = await getSettings()
  const prov = await one('select id, user_id, tier from providers where id = $1', [o.providerId])
  const gross = o.quote?.servicePrice || 0
  const comm = Math.round((gross * pct(s, prov.tier)) / 100)
  await tx(async (t) => {
    const r = await t.one(
      `update orders set laundry = laundry || $2::jsonb, provider_earning = $3, platform_fee = platform_fee + $4, updated_at = now()
       where id = $1 and laundry->>'stage' = 'at_laundry' returning id`,
      [o.id, JSON.stringify({ stage: 'ready', readyAt: new Date().toISOString() }), gross - comm, comm])
    need(r, 'Laundry already marked ready')
    if (gross > 0) await walletMove(t, prov.userId, gross, { kind: 'earning', orderId: o.id, note: 'Laundry service' })
    if (comm > 0) await walletMove(t, prov.userId, -comm, { kind: 'commission', orderId: o.id, note: `${pct(s, prov.tier)}% platform commission`, allowNegative: true })
    await t.exec('update providers set jobs_done = jobs_done + 1 where id = $1', [prov.id])
    await t.one('insert into order_events(order_id, status, actor_id, note) values ($1,$2,$3,$4) returning id', [o.id, 'delivered', actor?.id || null, 'Laundry ready'])
  })
  rt.user(prov.userId, 'wallet:update', {})
  const fresh = await loadOrder(o.id)
  if (l.returnMode === 'auto') {
    try { await createReturnLeg(fresh, { actor: null }) } catch (e) { console.error('[return leg]', e.message) }
  } else if (l.returnMode === 'self') {
    await exec(`update orders set laundry = laundry || '{"stage":"awaiting_collection"}'::jsonb where id = $1`, [o.id])
    await notify(o.customerId, { type: 'order', title: 'Laundry ready for collection', body: `Order ${o.id} is ready at ${o.providerName}.`, data: { orderId: o.id } })
  } else {
    await notify(o.customerId, { type: 'order', title: 'Laundry ready', body: `Choose when and where to have order ${o.id} returned.`, data: { orderId: o.id, action: 'return' } })
  }
  await emitUpdate(o.id, { silent: true })
}

// Create the laundry return order (laundry -> customer). Own quote; payment mirrors the parent's method.
export async function createReturnLeg(parent, { returnTo, actor = null, payMethod, phone } = {}) {
  const l = parent.laundry || {}
  if (!parent.laundry || parent.leg !== 'out') throw conflict('Not a laundry order')
  if (l.stage !== 'ready') throw conflict('Laundry is not ready yet')
  if (l.returnOrderId) throw conflict('Return already arranged')
  const s = await getSettings()
  const dest = returnTo || l.returnTo || parent.pickup
  const from = { lat: parent.dropoff.lat, lng: parent.dropoff.lng }
  const to = { lat: Number(dest.lat), lng: Number(dest.lng) }
  if (!Number.isFinite(to.lat) || !Number.isFinite(to.lng)) throw invalid('Where should we return it?', { returnTo: 'Required' })
  const km = roadKmS(from, to, s)
  let mode = parent.mode
  if (km > s.modes[mode].maxKm) mode = modesForKm(km, s).sort((a, b) => a.base - b.base)[0]?.id
  if (!mode) throw invalid('That address is too far for a return delivery', { returnTo: 'Too far' })
  const qt = quote({ kind: 'errand', mode, from, to, rush: false, budget: 0, servicePrice: 0 }, s)
  const method = payMethod || parent.payMethod
  let id
  for (let i = 0; i < 4 && !id; i++) {
    try {
      const code = orderCode()
      const row = await tx(async (t) => {
        const r = await t.one(
          `insert into orders(id, customer_id, category_id, leg, parent_id, provider_id, mode, status, shop, pickup, dropoff, lines, extras, items_total, notes,
             when_day, rush, quote, total, pay_method, pay_status, handover_code, laundry, route_km)
           values ($1,$2,$3,'return',$4,$5,$6,'pending_payment',$7::jsonb,$8::jsonb,$9::jsonb,'[]','[]',0,$10,'asap',false,$11::jsonb,$12,$13,'pending',$14,$15::jsonb,$16) returning id`,
          [code, parent.customerId, parent.categoryId, parent.id, parent.providerId, mode, JSON.stringify(parent.shop), JSON.stringify(parent.dropoff), JSON.stringify({ ...dest, lat: to.lat, lng: to.lng }),
            `Return of laundry order ${parent.id}`, JSON.stringify(qt), qt.total, method, handoverCode(), JSON.stringify({ stage: 'return', parentId: parent.id }), qt.km])
        await t.one(`insert into order_events(order_id, status, actor_id, note) values ($1,'pending_payment',$2,'Return leg created') returning id`, [code, actor?.id || null])
        await t.exec(`update orders set laundry = laundry || $2::jsonb, updated_at = now() where id = $1`,
          [parent.id, JSON.stringify({ stage: 'returning', returnOrderId: code, returnTo: { ...dest, lat: to.lat, lng: to.lng } })])
        return r
      })
      id = row.id
    } catch (e) {
      if (e.code === '23505' && e.constraint === 'orders_pkey') continue // order code collision, retry
      throw e.code === '23505' ? conflict('Return already arranged') : e
    }
  }
  if (!id) throw conflict('Could not create the return order, try again')
  await payNewOrder(id, { method, userId: parent.customerId, phone, total: qt.total })
  return loadOrder(id)
}

// Settle a freshly inserted pending_payment order with its chosen method. Returns { payment?, error? }.
export async function payNewOrder(id, { method, userId, phone, total }) {
  if (method === 'cash') { await placeOrder(id, { payStatus: 'cod' }); return {} }
  if (method === 'wallet') {
    const ok = await tx(async (t) => {
      const bal = await walletMove(t, userId, -total, { kind: 'order_payment', orderId: id, note: `Order ${id}` })
      if (bal == null) return false
      await t.one(`insert into payments(order_id, user_id, purpose, method, amount, status) values ($1,$2,'order','wallet',$3,'success') returning id`, [id, userId, total])
      return true
    })
    if (ok) { rt.user(userId, 'wallet:update', {}); await placeOrder(id, { payStatus: 'paid' }); return {} }
    await notify(userId, { type: 'payment', title: 'Wallet balance too low', body: `Top up or pay order ${id} with M-Pesa.`, data: { orderId: id } })
    return { error: 'Wallet balance too low - pay with M-Pesa or top up' }
  }
  try {
    const u = phone ? { phone } : await one('select phone from users where id = $1', [userId])
    return { payment: await initiateStk({ userId, phone: u.phone, amount: total, purpose: 'order', orderId: id, reference: id, description: 'Shughuli' }) }
  } catch (e) { return { error: e.message } }
}

// ---------- payments ----------
// Called by lib/mpesa.processCallback exactly once per payment.
export async function settlePayment(pay) {
  const ok = pay.status === 'success'
  rt.user(pay.userId, 'payment:update', { id: pay.id, status: pay.status, orderId: pay.orderId, purpose: pay.purpose, receipt: pay.mpesaReceipt })
  if (pay.purpose === 'wallet_topup') {
    if (ok) {
      const bal = await tx((t) => walletMove(t, pay.userId, pay.amount, { kind: 'topup', paymentId: pay.id, note: `M-Pesa ${pay.mpesaReceipt || ''}`.trim() }))
      rt.user(pay.userId, 'wallet:update', { balance: bal })
      await notify(pay.userId, { type: 'payment', title: 'Wallet topped up', body: `${kes(pay.amount)} added to your wallet.`, data: { paymentId: pay.id } })
    } else await notify(pay.userId, { type: 'payment', title: 'Top-up not completed', body: pay.resultDesc || 'The M-Pesa request did not complete.', data: { paymentId: pay.id } })
    return
  }
  if (pay.purpose !== 'order' || !pay.orderId) return
  const o = await one('select id, status, pay_status from orders where id = $1', [pay.orderId])
  if (!o) return
  if (ok) {
    if (o.status === 'pending_payment') {
      await placeOrder(o.id, { payStatus: 'paid' })
    } else if (o.status === 'cancelled' && o.payStatus !== 'refunded') {
      await tx(async (t) => {
        await walletMove(t, pay.userId, pay.amount, { kind: 'refund', orderId: o.id, paymentId: pay.id, note: 'Payment received after cancellation' })
        await t.exec(`update orders set pay_status = 'refunded' where id = $1`, [o.id])
      })
      rt.user(pay.userId, 'wallet:update', {})
    } else {
      // order already paid/placed (e.g. a second STK prompt was also approved): keep the money safe in the wallet
      await tx((t) => walletMove(t, pay.userId, pay.amount, { kind: 'refund', orderId: o.id, paymentId: pay.id, note: 'Duplicate payment credited to wallet' }))
      rt.user(pay.userId, 'wallet:update', {})
    }
  } else {
    await notify(pay.userId, { type: 'payment', title: 'Payment not completed', body: `Order ${o.id} is waiting - try M-Pesa again or choose another method.`, data: { orderId: o.id } })
    await exec(`update orders set pay_status = 'failed' where id = $1 and status = 'pending_payment'`, [o.id])
    await emitUpdate(o.id, { silent: true })
  }
}

// ---------- cancel / refund ----------
const CANCEL_FROM = ['pending_payment', 'placed', 'accepted', 'ready']
export async function cancelOrder(o, { actor, reason, from = CANCEL_FROM, set = {}, force = false }) {
  await tx(async (t) => {
    const row = await transition(o.id, {
      from: force ? [...CANCEL_FROM, 'assigned', 'picked_up', 'on_the_way'] : from, to: 'cancelled', actor, note: reason,
      set: { cancel_reason: reason || null, cancelled_by: actor?.id || null, ...set }, run: t,
    })
    need(row, 'This order can no longer be cancelled')
    if (row.payStatus === 'paid' && o.payMethod !== 'cash') {
      const back = row.total - (row.releasedItems || 0)
      if (back > 0) await walletMove(t, o.customerId, back, { kind: 'refund', orderId: o.id, note: `Refund for cancelled order ${o.id}` })
      await t.exec(`update orders set pay_status = 'refunded' where id = $1`, [o.id])
    }
    await t.exec(`update payments set status = 'cancelled', updated_at = now() where order_id = $1 and status in ('initiated','pending')`, [o.id])
  })
  rt.user(o.customerId, 'wallet:update', {})
  rt.riders('job:taken', { orderId: o.id, cancelled: true })
  await emitUpdate(o.id)
}

// ---------- dispatch ----------
const MODE_OK = `(coalesce(jsonb_array_length(case when jsonb_typeof(p.vehicle->'modes') = 'array' then p.vehicle->'modes' else '[]'::jsonb end), 0) = 0 or p.vehicle->'modes' ? o.mode)`
const pickupDist = (a, b) => sqlDistKm(`(o.pickup->>'lat')::float8`, `(o.pickup->>'lng')::float8`, a, b)

export function jobShape(o, distanceKm, s, tier = 'starter') {
  const gross = (o.quote?.delivery || 0) + (o.quote?.night || 0)
  const radius = radiusFor(o, s)
  return {
    orderId: o.id, categoryId: o.categoryId, categoryName: o.catName, leg: o.leg, mode: o.mode, pickup: o.pickup, dropoff: o.dropoff,
    km: o.routeKm, distanceKm: distanceKm == null ? null : Math.round(distanceKm * 100) / 100, rush: o.rush,
    earning: gross - Math.round((gross * pct(s, tier)) / 100), payMethod: o.payMethod,
    cashToCollect: o.payMethod === 'cash' ? o.total : 0, itemsBudget: o.providerId ? 0 : o.quote?.budget || 0, createdAt: o.createdAt,
    when: { day: o.whenDay, slot: o.whenSlot, from: o.scheduledFrom, to: o.scheduledTo }, urgency: urgencyOf(o),
    stops: o.stops ? o.stops.map((x) => ({ kind: x.kind, name: x.name })) : null,
    radiusKm: radius, locked: distanceKm != null && distanceKm > radius, moveKm: distanceKm != null && distanceKm > radius ? +(distanceKm - radius).toFixed(2) : 0,
  }
}

// How close (km) a rider must be to take this order. It widens only when nobody has taken it for a while.
export function radiusFor(o, s, now = Date.now()) {
  const c = s.orders, heavy = HEAVY_MODES.includes(o.mode) ? 3 : 1
  let r = Number(c.dispatchRadiusKm)
  if (c.dispatchExpandAfterMin > 0 && o.readyAt) {
    const opens = o.scheduledFrom ? new Date(o.scheduledFrom).getTime() - c.dispatchLeadMinutes * 60_000 : 0
    const waiting = now - Math.max(new Date(o.readyAt).getTime(), opens)
    if (waiting >= c.dispatchExpandAfterMin * 60_000) r = Math.max(r, Number(c.dispatchExpandKm))
  }
  return +(r * heavy).toFixed(2)
}

// booked for later: don't ring riders until the window is near (they can still claim it from the board)
export const inDispatchWindow = (o, s, now = Date.now()) => !o.scheduledFrom || new Date(o.scheduledFrom).getTime() - now <= s.orders.dispatchLeadMinutes * 60_000

// Offer a ready order to approved + online riders near the pickup (nearest first). Returns count notified.
export async function dispatch(o) {
  if (!o || o.status !== 'ready' || o.riderId || o.catKind === 'service') return 0
  const s = await getSettings()
  if (!inDispatchWindow(o, s)) return 0
  const radius = radiusFor(o, s)
  const pl = Number(o.pickup?.lat), pg = Number(o.pickup?.lng)
  if (!Number.isFinite(pl) || !Number.isFinite(pg)) return 0
  const riders = await q(
    `select p.id, p.user_id, p.tier, ${sqlDistKm('p.last_lat', 'p.last_lng', '$1::float8', '$2::float8')} as dist
       from providers p, (select $3::text as mode) o
      where p.type in ('rider','mover') and p.status = 'approved' and p.online and p.last_lat is not null
        and p.last_ping_at > now() - interval '30 minutes' and ${MODE_OK}
        and ${sqlDistKm('p.last_lat', 'p.last_lng', '$1::float8', '$2::float8')} <= $4
      order by dist asc limit 25`, [pl, pg, o.mode, radius])
  for (const r of riders) rt.user(r.userId, 'job:new', jobShape(o, r.dist, s, r.tier))
  // a rider whose app is closed hears about it too
  for (const r of riders) sendPush(r.userId, { id: o.id, title: 'New job near you', body: `${o.pickup?.name || 'Pickup'} · ${Number(r.dist).toFixed(1)} km away`, type: 'job', data: { orderId: o.id, url: '/partner/jobs' } }).catch(() => {})
  await exec(`update orders set alerts = alerts || jsonb_build_object('dispatched', $2::float8) where id = $1`, [o.id, radius])
  return riders.length
}

// Open jobs for a rider: takeable ones first, then nearby ones that stay locked until the rider is close enough.
export async function openJobs(rider, pos) {
  const s = await getSettings()
  const view = Math.max(Number(s.orders.nearbyViewKm), Number(s.orders.dispatchRadiusKm))
  const modes = Array.isArray(rider.vehicle?.modes) && rider.vehicle.modes.length ? rider.vehicle.modes : null
  const rows = await q(
    `select o.*, cat.name as cat_name, ${pickupDist('$1::float8', '$2::float8')} as dist
       from orders o join categories cat on cat.id = o.category_id
      where o.status = 'ready' and o.rider_id is null and o.pay_status in ('paid','cod') and cat.kind <> 'service'
        and ($3::text[] is null or o.mode = any($3::text[]))
        and ${pickupDist('$1::float8', '$2::float8')} <= case when o.mode in ('pickup','canter') then $4::float8 * 3 else $4::float8 end
      order by dist asc, o.created_at asc limit 40`, [pos.lat, pos.lng, modes, view])
  return rows.map((o) => jobShape(o, o.dist, s, rider.tier)).sort((a, b) => a.locked - b.locked || a.distanceKm - b.distanceKm)
}

export async function riderAccept(orderId, rider) {
  const o = await loadOrder(orderId)
  if (!o || o.catKind === 'service') throw notFound('Job not found')
  const veh = rider.vehicle?.modes
  if (Array.isArray(veh) && veh.length && !veh.includes(o.mode)) throw invalid('Your vehicle cannot take this job', { mode: `Needs ${o.mode}` })
  const busy = await one(`select count(*)::int as n from orders where rider_id = $1 and status = any($2::text[])`, [rider.id, RIDER_ACTIVE])
  if (busy.n >= 2) throw conflict('Finish your current jobs before taking another')
  const s = await getSettings()
  const here = await one('select last_lat, last_lng from providers where id = $1', [rider.id])
  if (here?.lastLat == null) throw conflict('Go online and share your location first')
  const dist = haversine({ lat: here.lastLat, lng: here.lastLng }, { lat: Number(o.pickup.lat), lng: Number(o.pickup.lng) })
  const radius = radiusFor(o, s)
  if (dist > radius) throw conflict(`You are ${dist.toFixed(1)} km from the pickup. Get within ${radius} km to take this job.`)
  if (o.payMethod === 'cash' && s.orders.riderCashLimit > 0) {
    const owe = await one(`select coalesce(sum(amount),0)::int as n from rider_cash where user_id = $1 and status = 'owing'`, [rider.userId])
    if (owe.n >= s.orders.riderCashLimit) throw conflict(`Hand in the KES ${owe.n} cash you are holding before taking more cash jobs`)
  }
  const row = await transition(orderId, { from: ['ready'], to: 'assigned', actor: { id: rider.userId }, guard: 'rider_id is null', set: { rider_id: rider.id, vehicle_snap: rider.vehicle?.plate || rider.vehicle?.modes?.length ? { ...rider.vehicle, mode: rider.vehicle?.modes?.[0] } : null } })
  if (!row) throw conflict('This job was already taken')
  rt.riders('job:taken', { orderId, riderId: rider.id })
  await emitUpdate(orderId)
  return loadOrder(orderId)
}

export async function riderRelease(o, rider, actor) {
  const row = await transition(o.id, { from: ['assigned'], to: 'ready', actor, note: 'Rider released the job', guard: 'rider_id = ' + `'${rider.id}'`, set: { rider_id: null, assigned_at: null } })
  need(row, 'You can only release a job before pickup')
  await emitUpdate(o.id, { silent: true })
  await notify(o.customerId, { type: 'order', title: 'Finding you another rider', body: `The previous rider released order ${o.id}.`, data: { orderId: o.id } })
  await dispatch(await loadOrder(o.id))
}

// ---------- rider progress / delivery ----------
export const codeStage = (o) => (o.laundry && o.leg === 'out' ? 'picked_up' : 'delivered') // customer is present at collection for laundry

export async function checkCode(o, code) {
  if (o.codeAttempts >= 5) throw new AppError(429, 'locked', 'Too many wrong codes. Please contact support.')
  if (String(code || '').trim() !== o.handoverCode) {
    await exec('update orders set code_attempts = code_attempts + 1 where id = $1', [o.id])
    throw invalid('That handover code is not correct', { code: 'Wrong code' })
  }
}

export async function riderProgress(o, rider, status, { code, actualItemsTotal, receiptUrl, proofUrl, lat, lng, goodsReceived }) {
  const actor = { id: rider.userId }
  if (o.riderId !== rider.id) throw forbidden('This is not your job')
  const s = await getSettings()
  if (o.stops && status !== 'delivered') throw conflict('Tick off the stops one by one on this errand')
  if (o.stops && o.stops.slice(0, -1).some((x) => !x.doneAt)) throw conflict('Finish the earlier stops first')
  if (status === 'picked_up') {
    if (codeStage(o) === 'picked_up') await checkCode(o, code)
    else if (o.providerId && o.catKind !== 'service') {
      // shop pickup: optional confirmation code from the shop, or the rider's own "goods received" tap (see settings.payments.release.pickupCheck)
      const mode = s.payments.release.pickupCheck
      if (code && String(code).trim() !== o.pickupCode) throw invalid('That pickup code is not correct', { code: 'Wrong code' })
      if (mode === 'code' && !code) throw invalid("Enter the shop's pickup code", { code: 'Required' })
      if (mode === 'either' && !code && goodsReceived !== true) throw invalid("Enter the shop's pickup code or confirm goods received", { code: 'Required' })
      if (o.paymentMode === 'direct' && !o.shopPaymentConfirmedAt) throw conflict('Wait for the shop to confirm payment before taking the goods')
    }
    const set = {}
    if (o.providerId == null && o.catKind !== 'service' && o.payMethod !== 'cash' && s.payments.release.itemsTo === 'pickup_confirmed' && s.payments.release.requireReceiptCustom && (o.quote?.budget || 0) > 0) {
      if (actualItemsTotal == null) throw invalid('Enter what you actually paid at the shop', { actualItemsTotal: 'Required' })
      if (!receiptUrl) throw invalid('Upload the shop receipt', { receiptUrl: 'Required' })
    }
    set.pickup_confirmed_at = new Date().toISOString()
    if (actualItemsTotal != null) {
      const cap = Math.floor((o.quote?.budget || 0) * (1 + Number(s.orders.maxBudgetOverrunPct || 0) / 100))
      if (o.providerId) throw invalid('Prices are fixed by the provider', { actualItemsTotal: 'Not applicable' })
      if (actualItemsTotal > cap) throw invalid(`Items cost more than the customer's budget (${kes(cap)})`, { actualItemsTotal: `Max ${cap}` })
      set.actual_items_total = actualItemsTotal
    }
    if (receiptUrl) set.receipt_url = receiptUrl
    if (proofUrl) set.proof_url = proofUrl
    need(await transition(o.id, { from: ['assigned'], to: 'picked_up', actor, lat, lng, set }), 'Order is not waiting for pickup')
    if (codeStage(o) !== 'picked_up') await releaseItems(await loadOrder(o.id)).catch((e) => console.error('[release]', e.message))
  } else if (status === 'on_the_way') {
    need(await transition(o.id, { from: ['picked_up'], to: 'on_the_way', actor, lat, lng }), 'Mark the order picked up first')
  } else if (status === 'delivered') {
    if (codeStage(o) === 'delivered') await checkCode(o, code)
    if (proofUrl) await exec('update orders set proof_url = $2 where id = $1', [o.id, proofUrl])
    await finishDelivery(o, { actor, lat, lng, from: ['picked_up', 'on_the_way'] })
  } else throw invalid('Unknown status', { status: 'Use picked_up, on_the_way or delivered' })
  await emitUpdate(o.id)
  return loadOrder(o.id)
}

// Service provider completes an at-customer job.
export async function serviceComplete(o, user, { code, lat, lng }) {
  if (o.catKind !== 'service') throw conflict('Not a service job')
  await checkCode(o, code)
  await finishDelivery(o, { actor: user, lat, lng, from: ['accepted', 'on_the_way'] })
  await emitUpdate(o.id)
}

// Delivered: persist split, credit ledgers, record cash owed, bump counters. Idempotent through the guarded transition.
export async function finishDelivery(o, { actor, lat = null, lng = null, from }) {
  const s = await getSettings()
  const done = await tx(async (t) => {
    const row = await transition(o.id, { from, to: 'delivered', actor, lat, lng, run: t })
    if (!row) return null
    const rider = o.riderId ? await t.one('select id, user_id, tier from providers where id = $1', [o.riderId]) : null
    const prov = o.providerId ? await t.one('select id, user_id, tier from providers where id = $1', [o.providerId]) : null
    const qd = o.quote || {}
    const rel = await t.one('select items_released_at, payment_mode from orders where id = $1', [o.id])
    const released = !!rel?.itemsReleasedAt, direct = rel?.paymentMode === 'direct'
    const cash = o.payMethod === 'cash'
    const isService = o.catKind === 'service'
    const isLaundry = !!o.laundry
    let riderGross = 0, provGross = 0
    if (isService) provGross = (qd.servicePrice || 0) + (qd.delivery || 0) + (qd.night || 0)
    else {
      riderGross = (qd.delivery || 0) + (qd.night || 0)
      if (prov && o.leg === 'out' && !isLaundry && !released && !direct) provGross = qd.budget || 0
    }
    const riderComm = rider ? Math.round((riderGross * pct(s, rider.tier)) / 100) : 0
    const directComm = direct && prov && s.payments.collection.directCommission === 'wallet_debit' ? Math.round(((qd.budget || 0) * pct(s, prov.tier)) / 100) : 0
    const provComm = prov && provGross ? Math.round((provGross * pct(s, prov.tier)) / 100) : directComm
    const riderEarn = rider ? riderGross - riderComm : 0
    const provEarn = direct ? 0 : provGross - provComm
    // goods money for provider-less errands: the rider fronts it, unused budget goes back to the customer
    const budget = qd.budget || 0
    const fronted = !prov && !isService && budget > 0 && !released
    const spent = fronted ? Math.min(budget, o.actualItemsTotal ?? budget) : 0
    const refund = fronted ? budget - spent : 0
    const collected = cash ? o.total - refund : 0

    if (!cash) {
      if (rider) {
        if (riderGross) await walletMove(t, rider.userId, riderGross, { kind: 'earning', orderId: o.id, note: 'Delivery' })
        if (riderComm) await walletMove(t, rider.userId, -riderComm, { kind: 'commission', orderId: o.id, note: `${pct(s, rider.tier)}% platform commission`, allowNegative: true })
        if (spent) await walletMove(t, rider.userId, spent, { kind: 'reimbursement', orderId: o.id, note: 'Items bought for customer' })
      }
      if (refund) await walletMove(t, o.customerId, refund, { kind: 'refund', orderId: o.id, note: 'Unused item budget' })
    }
    if (prov && provGross && (!cash || !isService)) {
      await walletMove(t, prov.userId, provGross, { kind: 'earning', orderId: o.id, note: isService ? 'Service' : 'Goods sold' })
      if (provComm) await walletMove(t, prov.userId, -provComm, { kind: 'commission', orderId: o.id, note: `${pct(s, prov.tier)}% platform commission`, allowNegative: true })
    }
    if (directComm) await walletMove(t, prov.userId, -directComm, { kind: 'commission', orderId: o.id, note: `${pct(s, prov.tier)}% commission on direct-paid goods`, allowNegative: true })
    if (cash) {
      const collector = isService ? prov : rider
      const owed = Math.max(0, collected - (isService ? provEarn : riderEarn) - (fronted ? spent : 0))
      if (collector && owed > 0) await t.exec('insert into rider_cash(order_id, provider_id, user_id, amount) values ($1,$2,$3,$4) on conflict (order_id) do nothing', [o.id, collector.id, collector.userId, owed])
    }
    const platform = riderComm + (released ? 0 : provComm) + (qd.fee || 0)
    await t.exec(
      `update orders set rider_earning = $2, provider_earning = provider_earning + $3, platform_fee = platform_fee + $4, cash_collected = $5,
         pay_status = case when pay_status = 'cod' then 'paid' else pay_status end,
         laundry = case when laundry is not null and leg = 'out' then laundry || '{"stage":"at_laundry"}'::jsonb else laundry end
       where id = $1`, [o.id, riderEarn, isLaundry ? 0 : provEarn, platform, collected])
    if (rider) await t.exec('update providers set jobs_done = jobs_done + 1 where id = $1', [rider.id])
    if (prov && o.leg === 'out' && !isLaundry) await t.exec('update providers set jobs_done = jobs_done + 1 where id = $1', [prov.id])
    for (const l of o.lines || []) if (l.itemId) await t.exec('update provider_items set sales_count = sales_count + $2 where id = $1', [l.itemId, Math.max(1, Number(l.qty) || 1)])
    return { riderUser: rider?.userId, provUser: prov?.userId, custRefund: refund, riderProv: rider, riderEarn }
  })
  if (!done) throw conflict('This order is not in a state that can be delivered')
  if (done.riderProv && done.riderEarn > 0 && o.payMethod !== 'cash' && s.payments.payout.rider === 'instant') {
    const rp = await one('select * from providers where id = $1', [done.riderProv.id])
    await autoPayout(rp, done.riderEarn, 'instant')
  }
  for (const u of [done.riderUser, done.provUser, done.custRefund ? o.customerId : null]) if (u) rt.user(u, 'wallet:update', {})
  if (o.laundry && o.leg === 'out') {
    const prov = o.providerId && (await one('select user_id from providers where id = $1', [o.providerId]))
    if (prov) await notify(prov.userId, { type: 'order', title: `Laundry arrived (${o.id})`, body: 'Mark it ready when washing is done - the return trip is arranged automatically.', data: { orderId: o.id } })
  }
}

// ---------- rider position ----------
export async function recordPing(rider, { lat, lng, heading = null, speed = null, accuracy = null }) {
  await exec('update providers set last_lat = $2, last_lng = $3, last_ping_at = now() where id = $1', [rider.id, lat, lng])
  const active = await q(`select o.id, o.customer_id, o.status, o.pickup, o.dropoff, o.provider_id, coalesce(o.alert_radius_m, u.alert_radius_m) as radius_m
    from orders o join users u on u.id = o.customer_id where o.rider_id = $1 and o.status = any($2::text[]) order by o.assigned_at`, [rider.id, RIDER_ACTIVE])
  const payload = { riderId: rider.id, lat, lng, heading, speed, at: new Date().toISOString() }
  if (active.length) {
    await exec('insert into rider_pings(provider_id, order_id, lat, lng, heading, speed, accuracy) values ($1,$2,$3,$4,$5,$6,$7)', [rider.id, active[0].id, lat, lng, heading, speed, accuracy])
    for (const o of active) rt.room([`order:${o.id}`, `user:${o.customerId}`], 'rider:pos', { orderId: o.id, ...payload })
    for (const o of active) await proximity(o, { lat, lng }).catch((e) => console.error('[proximity]', e.message))
  }
  rt.admin('rider:pos', { orderId: active[0]?.id || null, ...payload })
}

// Claim an alert exactly once per order.
export async function claimAlert(orderId, key) {
  return !!(await one(`update orders set alerts = alerts || jsonb_build_object($2::text, now()) where id = $1 and not (alerts ? $2::text) returning id`, [orderId, key]))
}

async function proximity(o, pos) {
  const toM = (p) => Math.round(haversine(pos, { lat: Number(p.lat), lng: Number(p.lng) }) * 1000)
  if (o.status === 'assigned') {
    const m = toM(o.pickup)
    if (o.providerId && m <= 400 && (await claimAlert(o.id, 'nearShop'))) {
      const p = await one('select user_id from providers where id = $1', [o.providerId])
      await notify(p.userId, { type: 'order', title: `Rider arriving for ${o.id}`, body: 'Have the order ready at the counter.', data: { orderId: o.id } })
    }
    return
  }
  const radius = Number(o.radiusM) || 0
  const m = toM(o.dropoff)
  if (radius > 0 && m <= radius && (await claimAlert(o.id, 'near'))) {
    const text = m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.max(50, Math.round(m / 50) * 50)} m`
    rt.user(o.customerId, 'rider:near', { orderId: o.id, meters: m })
    await notify(o.customerId, { type: 'order', title: 'Your rider is nearby', body: `About ${text} away with order ${o.id}. Have your code ready.`, data: { orderId: o.id, meters: m } })
  }
}

// Multi-stop errand: the rider ticks off each stop in order. The last stop is completed by delivery with the handover code.
export async function completeStop(o, rider, idx, { spent, receiptUrl, lat, lng }) {
  if (o.riderId !== rider.id) throw forbidden('This is not your job')
  if (!o.stops) throw conflict('This errand has no stops')
  if (!['assigned', 'picked_up', 'on_the_way'].includes(o.status)) throw conflict('This order is not in progress')
  if (idx < 0 || idx >= o.stops.length - 1) throw invalid('Use "Delivered" for the last stop', { stop: 'Last stop' })
  if (o.stops[idx].doneAt) throw conflict('That stop is already done')
  if (o.stops.slice(0, idx).some((x) => !x.doneAt)) throw conflict('Finish the earlier stops first')
  const s = await getSettings()
  const stop = o.stops[idx]
  if (stop.budget > 0) {
    if (spent == null) throw invalid('Enter what you paid at this stop', { spent: 'Required' })
    const cap = Math.floor(stop.budget * (1 + Number(s.orders.maxBudgetOverrunPct || 0) / 100))
    if (spent > cap) throw invalid(`That is more than the customer's budget for this stop (${kes(cap)})`, { spent: `Max ${cap}` })
    if (spent > 0 && !receiptUrl && o.payMethod !== 'cash' && s.payments.release.requireReceiptCustom) throw invalid('Add a photo of the receipt', { receiptUrl: 'Required' })
  }
  const stops = o.stops.map((x, i) => (i === idx ? { ...x, doneAt: new Date().toISOString(), spent: stop.budget > 0 ? spent : 0, receiptUrl: receiptUrl || null } : x))
  const total = stops.reduce((a, x) => a + (x.spent || 0), 0)
  const row = await one(`update orders set stops = $2::jsonb, actual_items_total = $3, receipt_url = coalesce($4, receipt_url), updated_at = now()
    where id = $1 and stops = $5::jsonb returning id`, [o.id, JSON.stringify(stops), total, receiptUrl || null, JSON.stringify(o.stops)])
  if (!row) throw conflict('This errand just changed, reload and try again')
  const actor = { id: rider.userId }
  const note = `Stop ${idx + 1} done: ${stop.name}`
  if (o.status === 'assigned') await transition(o.id, { from: ['assigned'], to: 'picked_up', actor, lat, lng, note })
  else await exec('insert into order_events(order_id, status, lat, lng, actor_id, note) values ($1,$2,$3,$4,$5,$6)', [o.id, o.status, lat ?? null, lng ?? null, actor.id, note])
  if (idx === stops.length - 2) await transition(o.id, { from: ['picked_up'], to: 'on_the_way', actor, lat, lng })
  await emitUpdate(o.id, { silent: true })
  await notify(o.customerId, { type: 'order', title: note, body: `Next: ${stops[idx + 1].name}`, data: { orderId: o.id } })
  return loadOrder(o.id)
}

// Ping from a rider's own device (HTTP or socket). Requires an approved, online rider who has consented to location sharing.
const lastPing = new Map()
export async function pingFromUser(userId, p) {
  const lat = Number(p?.lat), lng = Number(p?.lng)
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180) || p?.lat == null || p?.lng == null) throw invalid('Send a valid position', { lat: 'Invalid' })
  const rider = await getMyProvider(userId, ['rider', 'mover'])
  if (!rider || rider.status !== 'approved') throw forbidden('Only approved riders can share a position')
  if (!rider.online) throw conflict('Go online first')
  const u = await one('select location_consent from users where id = $1', [userId])
  if (!u?.locationConsent) throw forbidden('Location sharing is off - allow it to receive jobs')
  const now = Date.now()
  if (now - (lastPing.get(rider.id) || 0) < 700) return { ok: true, skipped: true }
  lastPing.set(rider.id, now)
  const num = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v))
  await recordPing(rider, { lat, lng, heading: num(p.heading), speed: num(p.speed), accuracy: num(p.accuracy) })
  await exec('update users set last_lat = $2, last_lng = $3, last_location_at = now() where id = $1', [userId, lat, lng])
  return { ok: true }
}
