import { Router } from 'express'
import { timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { one } from '../db.js'
import { wrap, parse, notFound, invalid, conflict, forbidden } from '../lib/errors.js'
import { requireAuth } from '../middleware/auth.js'
import { config } from '../config.js'
import { getSettings } from '../settings.js'
import { normalizePhone } from '../lib/phone.js'
import { initiateStk, processCallback, validCallbackSecret } from '../lib/mpesa.js'
import { processB2cResult, startPayoutScheduler, collectModeFor } from '../lib/payflow.js'
import { loadOrder } from '../lib/orderFlow.js'

export const mount = '/payments'
const r = Router()

export const shapePayment = (p) => ({
  id: p.id, orderId: p.orderId, purpose: p.purpose, method: p.method, amount: p.amount, status: p.status, phone: p.phone,
  receipt: p.mpesaReceipt, resultDesc: p.resultDesc, createdAt: p.createdAt, updatedAt: p.updatedAt,
})

// Safaricom webhook. The secret in the path is the only auth; always ACK once the secret is right so Daraja does not retry forever.
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y) }
r.post('/mpesa/callback/:secret', wrap(async (req, res) => {
  if (!(await validCallbackSecret(req.params.secret))) throw forbidden('Invalid callback')
  try { await processCallback(req.body) } catch (e) { console.error('[mpesa callback]', e) }
  res.json({ ResultCode: 0, ResultDesc: 'Accepted' })
}))

r.post('/mpesa/b2c/result/:secret', wrap(async (req, res) => {
  if (!(await validCallbackSecret(req.params.secret))) throw forbidden('Invalid callback')
  try { await processB2cResult(req.body) } catch (e) { console.error('[b2c result]', e) }
  res.json({ ResultCode: 0, ResultDesc: 'Accepted' })
}))
r.post('/mpesa/b2c/timeout/:secret', wrap(async (req, res) => {
  if (!(await validCallbackSecret(req.params.secret))) throw forbidden('Invalid callback')
  res.json({ ResultCode: 0, ResultDesc: 'Accepted' })
}))

// Public: how money moves on this platform (used by checkout, tracking and the partner app to explain "where your money goes").
r.get('/config', wrap(async (_req, res) => {
  const s = await getSettings()
  const { collection, release, payout, display } = s.payments
  res.json({ collection: { mode: collection.mode, allowSelfCollect: collection.allowSelfCollect }, release: { itemsTo: release.itemsTo }, payout: { shop: payout.shop, rider: payout.rider, minShop: payout.minShop, minRider: payout.minRider, dailyHour: payout.dailyHour }, display, commission: display.showCommission ? s.commission : null, serviceFeePct: s.pricing.serviceFeePct })
}))
// Public: how a given shop is paid (so checkout can show its paybill/till when it collects directly).
r.get('/provider/:id', wrap(async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) throw notFound('Provider not found')
  const p = await one(`select id, business_name, payment from providers where id = $1 and status = 'approved'`, [req.params.id])
  if (!p) throw notFound('Provider not found')
  const s = await getSettings()
  const mode = collectModeFor(p, s)
  res.json({ providerId: p.id, name: p.businessName, mode, methods: mode === 'direct' ? p.payment.methods : [] })
}))

r.use(requireAuth)

const phoneOf = (req, b) => {
  if (!b.phone) return req.user.phone
  const p = normalizePhone(b.phone)
  if (!p) throw invalid('Enter a valid M-Pesa number', { phone: 'Invalid phone' })
  return p
}

// {orderId} pays a pending_payment order (amount comes from the order); {walletTopUp: amount} tops up the wallet.
r.post('/mpesa/stk', wrap(async (req, res) => {
  const b = parse(z.object({ orderId: z.string().trim().max(20).optional(), walletTopUp: z.coerce.number().int().optional(), amount: z.coerce.number().int().optional(), phone: z.string().optional() }), req.body)
  const phone = phoneOf(req, b)
  if (b.orderId) {
    const o = await loadOrder(b.orderId.toUpperCase())
    if (!o || o.customerId !== req.user.id) throw notFound('Order not found')
    if (o.status !== 'pending_payment') throw conflict('This order is not waiting for payment')
    const recent = await one(`select * from payments where order_id = $1 and status in ('initiated','pending') and created_at > now() - interval '60 seconds' order by created_at desc limit 1`, [o.id])
    if (recent) return res.json({ ...shapePayment(recent), reused: true })
    if (o.payMethod !== 'mpesa') await one(`update orders set pay_method = 'mpesa', updated_at = now() where id = $1 and status = 'pending_payment' returning id`, [o.id])
    const pay = await initiateStk({ userId: req.user.id, phone, amount: o.total, purpose: 'order', orderId: o.id, reference: o.id, description: 'Shughuli' })
    return res.status(201).json(shapePayment(pay))
  }
  const amount = b.walletTopUp ?? b.amount
  if (amount == null) throw invalid('Send orderId or walletTopUp', { orderId: 'Required' })
  res.status(201).json(shapePayment(await topUp(req.user, amount, phone)))
}))

export async function topUp(user, amount, phone) {
  const s = await getSettings()
  if (!s.flags.walletEnabled) throw invalid('Wallet top-ups are not available right now', { amount: 'Unavailable' })
  if (!Number.isInteger(amount) || amount < 10 || amount > 150000) throw invalid('Top up between KES 10 and KES 150,000', { amount: 'Between 10 and 150000' })
  return initiateStk({ userId: user.id, phone, amount, purpose: 'wallet_topup', reference: 'Wallet', description: 'Wallet topup' })
}

r.get('/:id', wrap(async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) throw notFound('Payment not found')
  const p = await one('select * from payments where id = $1', [req.params.id])
  if (!p || (p.userId !== req.user.id && !req.user.roles.includes('admin'))) throw notFound('Payment not found')
  res.json(shapePayment(p))
}))

startPayoutScheduler()
export default r
