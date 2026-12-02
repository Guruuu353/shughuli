import { Router } from 'express'
import { z } from 'zod'
import { q, one, tx } from '../../db.js'
import { wrap, parse, notFound, badRequest, conflict } from '../errors.js'
import { audit } from '../audit.js'
import { notify } from '../notify.js'
import { rt } from '../realtime.js'
import { page, idParam, like, range, sendRows } from './util.js'

const r = Router()
const STATUSES = ['pending_payment', 'placed', 'accepted', 'picking', 'enroute', 'delivered', 'cancelled']
const optRange = (query) => (query.from || query.to ? range(query) : null)

r.get('/orders', wrap(async (req, res) => {
  const { limit, offset } = page(req.query)
  const f = parse(z.object({
    status: z.enum(STATUSES).optional(), q: z.string().max(60).optional(), customerId: z.string().uuid().optional(),
    providerId: z.string().uuid().optional(), riderId: z.string().uuid().optional(), categoryId: z.string().max(40).optional(),
    payStatus: z.enum(['pending', 'paid', 'failed', 'refunded', 'cod']).optional(),
  }), req.query)
  const where = [], p = []
  const add = (sql, v) => { p.push(v); where.push(sql.replace('?', '$' + p.length)) }
  if (f.status) add('o.status = ?', f.status)
  if (f.payStatus) add('o.pay_status = ?', f.payStatus)
  if (f.customerId) add('o.customer_id = ?', f.customerId)
  if (f.providerId) add('o.provider_id = ?', f.providerId)
  if (f.riderId) add('o.rider_id = ?', f.riderId)
  if (f.categoryId) add('o.category_id = ?', f.categoryId)
  if (f.q) { p.push(like(f.q)); where.push(`(o.id ilike $${p.length} or u.name ilike $${p.length} or u.phone like $${p.length})`) }
  const rg = optRange(req.query)
  if (rg) { add('o.created_at >= ?', rg.from); add('o.created_at < ?', rg.to) }
  const w = where.length ? 'where ' + where.join(' and ') : ''
  const total = (await one(`select count(*) as n from orders o join users u on u.id = o.customer_id ${w}`, p)).n
  const items = await q(
    `select o.id, o.status, o.pay_status, o.pay_method, o.category_id, o.mode, o.total, o.platform_fee, o.rider_earning, o.provider_earning, o.customer_id, u.name as customer_name, u.phone as customer_phone,
            o.provider_id, pp.business_name as provider_name, o.rider_id, rp.business_name as rider_name, o.created_at, o.delivered_at
       from orders o join users u on u.id = o.customer_id left join providers pp on pp.id = o.provider_id left join providers rp on rp.id = o.rider_id
       ${w} order by o.created_at desc limit ${limit} offset ${offset}`, p)
  if (req.query.format === 'csv') return sendRows(req, res, 'orders', items)
  res.json({ items, total, limit, offset })
}))

r.get('/orders/:id', wrap(async (req, res) => {
  const o = await one('select * from orders where id = $1', [req.params.id])
  if (!o) throw notFound('Order not found')
  const [events, customer, provider, rider, payments] = await Promise.all([
    q('select * from order_events where order_id = $1 order by at, id', [o.id]),
    one('select id, name, phone, email from users where id = $1', [o.customerId]),
    o.providerId ? one('select id, business_name, phone, type from providers where id = $1', [o.providerId]) : null,
    o.riderId ? one('select id, user_id, business_name, phone, type, last_lat, last_lng, last_ping_at from providers where id = $1', [o.riderId]) : null,
    q('select * from payments where order_id = $1 order by created_at', [o.id]),
  ])
  res.json({ ...o, events, customer, provider, rider, payments })
}))

const orderPatch = z.object({
  riderId: z.string().uuid().nullable().optional(),
  status: z.literal('cancelled').optional(),
  reason: z.string().trim().max(300).optional(),
  notes: z.string().max(500).optional(),
}).strict()

r.patch('/orders/:id', wrap(async (req, res) => {
  const b = parse(orderPatch, req.body)
  if (b.status === 'cancelled' && (!b.reason || b.reason.length < 3)) throw badRequest('A reason is required to cancel')
  const out = await tx(async (t) => {
    const o = await t.one('select * from orders where id = $1 for update', [req.params.id])
    if (!o) throw notFound('Order not found')
    const done = ['delivered', 'cancelled'].includes(o.status)
    const result = { order: o, events: [], refund: null, newRider: null, oldRiderId: o.riderId }
    if (b.riderId !== undefined && b.riderId !== o.riderId) {
      if (done) throw conflict(`Order is already ${o.status}`)
      if (b.riderId) {
        const rp = await t.one(`select * from providers where id = $1 and type in ('rider','mover') and status = 'approved'`, [b.riderId])
        if (!rp) throw badRequest('Not an approved rider')
        result.newRider = rp
      }
      await t.exec('update orders set rider_id = $2, updated_at = now() where id = $1', [o.id, b.riderId])
      await t.exec('insert into order_events(order_id, status, actor_id, note) values ($1,$2,$3,$4)', [o.id, o.status, req.user.id, b.riderId ? 'Rider reassigned by admin' : 'Rider unassigned by admin'])
      result.events.push('reassign')
    }
    if (b.status === 'cancelled') {
      if (done) throw conflict(`Order is already ${o.status}`)
      await t.exec(`update orders set status='cancelled', cancelled_at=now(), cancel_reason=$2, cancelled_by=$3, updated_at=now() where id=$1`, [o.id, b.reason, req.user.id])
      await t.exec(`insert into order_events(order_id, status, actor_id, note) values ($1,'cancelled',$2,$3)`, [o.id, req.user.id, 'Cancelled by admin: ' + b.reason])
      if (o.payStatus === 'paid' && o.payMethod !== 'cash') {
        const u = await t.one('select wallet_balance from users where id = $1 for update', [o.customerId])
        const nb = Number(u.walletBalance) + o.total
        await t.exec('update users set wallet_balance = $2 where id = $1', [o.customerId, nb])
        await t.exec(`insert into ledger(user_id, kind, amount, balance_after, order_id, note) values ($1,'refund',$2,$3,$4,$5)`, [o.customerId, o.total, nb, o.id, 'Refund: order cancelled by admin'])
        await t.exec(`update orders set pay_status='refunded' where id=$1`, [o.id])
        result.refund = { amount: o.total, balance: nb }
      }
      result.events.push('cancel')
    }
    if (b.notes !== undefined) { await t.exec('update orders set notes = $2, updated_at = now() where id = $1', [o.id, b.notes]); result.events.push('notes') }
    if (!result.events.length) throw badRequest('Nothing to change')
    result.order = await t.one('select * from orders where id = $1', [o.id])
    return result
  })
  const { order, events, refund, newRider, oldRiderId } = out
  if (events.includes('reassign')) {
    await audit(req, 'order.reassign', 'order', order.id, { from: oldRiderId, to: order.riderId })
    if (newRider) await notify(newRider.userId, { type: 'job', title: 'Order assigned to you', body: `Order ${order.id} was assigned by support.`, data: { orderId: order.id } })
    if (oldRiderId) { const old = await one('select user_id from providers where id = $1', [oldRiderId]); if (old) await notify(old.userId, { type: 'job', title: 'Order reassigned', body: `Order ${order.id} was moved to another rider.`, data: { orderId: order.id } }) }
  }
  if (events.includes('cancel')) {
    await audit(req, 'order.cancel', 'order', order.id, { reason: b.reason, refund: refund?.amount || 0 })
    await notify(order.customerId, { type: 'order', title: 'Order cancelled', body: `Order ${order.id} was cancelled. ${b.reason}${refund ? ` KES ${refund.amount} refunded to your wallet.` : ''}`, data: { orderId: order.id } })
    if (refund) rt.user(order.customerId, 'wallet:update', { balance: refund.balance })
    for (const pid of [order.providerId, order.riderId].filter(Boolean)) {
      const p = await one('select user_id from providers where id = $1', [pid])
      if (p) await notify(p.userId, { type: 'order', title: 'Order cancelled', body: `Order ${order.id} was cancelled by support.`, data: { orderId: order.id } })
    }
  }
  if (events.includes('notes')) await audit(req, 'order.notes', 'order', order.id, {})
  rt.order(order.id, 'order:update', { id: order.id, status: order.status, riderId: order.riderId })
  res.json(order)
}))

// ---------------- payments / ledger / payouts ----------------
r.get('/payments', wrap(async (req, res) => {
  const { limit, offset } = page(req.query)
  const f = parse(z.object({
    status: z.enum(['initiated', 'pending', 'success', 'failed', 'cancelled', 'refunded']).optional(),
    purpose: z.enum(['order', 'wallet_topup', 'promotion', 'budget_topup']).optional(),
    method: z.enum(['mpesa', 'wallet', 'cash']).optional(), userId: z.string().uuid().optional(), q: z.string().max(60).optional(),
  }), req.query)
  const where = [], p = []
  const add = (sql, v) => { p.push(v); where.push(sql.replace('?', '$' + p.length)) }
  for (const [k, c] of [['status', 'p.status'], ['purpose', 'p.purpose'], ['method', 'p.method'], ['userId', 'p.user_id']]) if (f[k]) add(c + ' = ?', f[k])
  if (f.q) { p.push(like(f.q)); where.push(`(p.mpesa_receipt ilike $${p.length} or p.order_id ilike $${p.length} or p.phone like $${p.length})`) }
  const rg = optRange(req.query)
  if (rg) { add('p.created_at >= ?', rg.from); add('p.created_at < ?', rg.to) }
  const w = where.length ? 'where ' + where.join(' and ') : ''
  const total = (await one(`select count(*) as n from payments p ${w}`, p)).n
  const items = await q(`select p.id, p.order_id, p.user_id, u.name as user_name, p.purpose, p.method, p.amount, p.status, p.phone, p.mpesa_receipt, p.result_desc, p.created_at
    from payments p join users u on u.id = p.user_id ${w} order by p.created_at desc limit ${limit} offset ${offset}`, p)
  if (req.query.format === 'csv') return sendRows(req, res, 'payments', items)
  res.json({ items, total, limit, offset })
}))

r.get('/ledger', wrap(async (req, res) => {
  const { limit, offset } = page(req.query)
  const f = parse(z.object({
    userId: z.string().uuid().optional(), orderId: z.string().max(20).optional(),
    kind: z.enum(['topup', 'order_payment', 'refund', 'earning', 'reimbursement', 'commission', 'payout', 'adjustment', 'bonus']).optional(),
  }), req.query)
  const where = [], p = []
  const add = (sql, v) => { p.push(v); where.push(sql.replace('?', '$' + p.length)) }
  if (f.userId) add('l.user_id = ?', f.userId)
  if (f.orderId) add('l.order_id = ?', f.orderId)
  if (f.kind) add('l.kind = ?', f.kind)
  const rg = optRange(req.query)
  if (rg) { add('l.created_at >= ?', rg.from); add('l.created_at < ?', rg.to) }
  const w = where.length ? 'where ' + where.join(' and ') : ''
  const total = (await one(`select count(*) as n from ledger l ${w}`, p)).n
  const items = await q(`select l.*, u.name as user_name from ledger l join users u on u.id = l.user_id ${w} order by l.id desc limit ${limit} offset ${offset}`, p)
  if (req.query.format === 'csv') return sendRows(req, res, 'ledger', items)
  res.json({ items, total, limit, offset })
}))

r.get('/payouts', wrap(async (req, res) => {
  const { limit, offset } = page(req.query)
  const f = parse(z.object({ status: z.enum(['requested', 'approved', 'paid', 'rejected']).optional(), userId: z.string().uuid().optional() }), req.query)
  const where = [], p = []
  if (f.status) { p.push(f.status); where.push(`po.status = $${p.length}`) }
  if (f.userId) { p.push(f.userId); where.push(`po.user_id = $${p.length}`) }
  const w = where.length ? 'where ' + where.join(' and ') : ''
  const total = (await one(`select count(*) as n from payouts po ${w}`, p)).n
  const items = await q(`select po.*, u.name as user_name, u.phone as user_phone, pr.business_name from payouts po join users u on u.id = po.user_id left join providers pr on pr.id = po.provider_id
    ${w} order by (po.status = 'requested') desc, po.requested_at desc limit ${limit} offset ${offset}`, p)
  if (req.query.format === 'csv') return sendRows(req, res, 'payouts', items.map(({ method, ...x }) => ({ ...x, method: method?.method, methodPhone: method?.phone })))
  res.json({ items, total, limit, offset })
}))

// Wallet debit is assumed to happen when the payout is requested (routes/provider.js); marking paid only records the M-Pesa transfer.
r.post('/payouts/:id/pay', wrap(async (req, res) => {
  const id = idParam(req.params.id)
  const b = parse(z.object({ mpesaRef: z.string().trim().min(3).max(40), note: z.string().max(300).optional() }), req.body)
  const po = await one(`update payouts set status='paid', processed_by=$2, processed_at=now(), mpesa_ref=$3, note=coalesce($4, note) where id=$1 and status in ('requested','approved') returning *`,
    [id, req.user.id, b.mpesaRef, b.note ?? null])
  if (!po) {
    const cur = await one('select status from payouts where id = $1', [id])
    throw cur ? conflict(`Payout is already ${cur.status}`) : notFound('Payout not found')
  }
  await audit(req, 'payout.pay', 'payout', id, { amount: po.amount, mpesaRef: b.mpesaRef, userId: po.userId })
  await notify(po.userId, { type: 'payout', title: 'Payout sent', body: `KES ${po.amount} was sent to your M-Pesa. Ref ${b.mpesaRef}.`, data: { payoutId: id } })
  res.json(po)
}))

export default r
