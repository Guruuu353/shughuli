import { tx, q, one, exec } from '../db.js'
import { getSettings } from '../settings.js'
import { rt } from './realtime.js'
import { notify } from './notify.js'
import { AppError, conflict, invalid } from './errors.js'
import { walletMove, loadOrder, emitUpdate } from './orderFlow.js'
import { getMpesaConfig, b2cPay } from './mpesa.js'
import { normalizePhone } from './phone.js'
import { audit } from './audit.js'

const kes = (n) => 'KES ' + Number(n || 0).toLocaleString('en-KE')
const pct = (s, tier) => Number(s.commission?.[tier] ?? s.commission?.starter ?? 15)

// ---------- provider payment profile ----------
export const PAYBILL_RE = /^\d{5,7}$/
export function validatePaymentProfile(p) {
  const f = {}
  const methods = Array.isArray(p?.methods) ? p.methods : []
  if (p?.collectMode && !['platform', 'self'].includes(p.collectMode)) f['payment.collectMode'] = 'Choose platform or self'
  const out = []
  methods.forEach((m, i) => {
    const k = `payment.methods.${i}`
    if (m.type === 'paybill') {
      if (!PAYBILL_RE.test(String(m.number || '').trim())) f[k + '.number'] = 'Paybill must be 5 to 7 digits'
      out.push({ type: 'paybill', number: String(m.number || '').trim(), account: String(m.account || '').trim().slice(0, 40) })
    } else if (m.type === 'till') {
      if (!PAYBILL_RE.test(String(m.number || '').trim())) f[k + '.number'] = 'Till must be 5 to 7 digits'
      out.push({ type: 'till', number: String(m.number || '').trim() })
    } else if (m.type === 'phone') {
      const ph = normalizePhone(m.number)
      if (!ph) f[k + '.number'] = 'Use 2547XXXXXXXX or 07XXXXXXXX'
      out.push({ type: 'phone', number: ph || '', name: String(m.name || '').trim().slice(0, 80) })
    } else f[k + '.type'] = 'Use paybill, till or phone'
  })
  if (p?.collectMode === 'self' && !out.length) f['payment.methods'] = 'Add the paybill, till or phone customers should pay'
  if (Object.keys(f).length) throw invalid('Please check your payment details', f)
  return { collectMode: p?.collectMode || 'platform', methods: out, payoutPreferred: ['mpesa', 'paybill', 'till'].includes(p?.payoutPreferred) ? p.payoutPreferred : 'mpesa' }
}

// 'direct' when the platform allows self-collection, the shop chose it and has a payment method.
export function collectModeFor(provider, s) {
  const c = s.payments.collection
  if (provider && c.mode === 'shop_choice' && c.allowSelfCollect && provider.payment?.collectMode === 'self' && provider.payment.methods?.length) return 'direct'
  return 'platform'
}

// ---------- payouts ----------
const heldSql = `coalesce((select sum(amount) from payouts where user_id = $1 and status in ('requested','approved')), 0)::int`
export async function availableBalance(userId) {
  const u = await one('select wallet_balance from users where id = $1', [userId])
  const held = (await one(`select ${heldSql} as h`, [userId])).h
  return { balance: u.walletBalance, held, available: Math.max(0, u.walletBalance - held) }
}
export async function createPayout({ userId, providerId, amount, method, source = 'request', note = null }) {
  return one('insert into payouts(user_id, provider_id, amount, method, source, note) values ($1,$2,$3,$4::jsonb,$5,$6) returning *', [userId, providerId, amount, JSON.stringify(method), source, note])
}
const payoutMethod = (prov) => ({ method: 'mpesa', ...(prov.payout || {}), phone: normalizePhone(prov.payout?.phone || prov.phone) })

// Auto payout for an amount just earned. Skips quietly when below the minimum or no phone.
export async function autoPayout(prov, amount, source) {
  try {
    const s = await getSettings()
    const min = ['rider', 'mover'].includes(prov.type) ? s.payments.payout.minRider : s.payments.payout.minShop
    const { available } = await availableBalance(prov.userId)
    const amt = Math.min(Math.round(amount), available)
    const m = payoutMethod(prov)
    if (amt < Math.max(1, min) || !m.phone) return null
    const po = await createPayout({ userId: prov.userId, providerId: prov.id, amount: amt, method: m, source })
    rt.admin('payout:requested', { id: po.id, amount: amt })
    const mc = await getMpesaConfig()
    if (s.payments.payout.autoB2c && mc.b2cReady) await payPayout(po.id, { actor: null, useB2c: true }).catch((e) => console.error('[autoB2c]', e.message))
    return po
  } catch (e) { console.error('[autoPayout]', e.message); return null }
}

// Mark a payout paid: manual reference or B2C. Debits the wallet when it completes.
export async function payPayout(id, { actor, mpesaRef, useB2c = false, note = null }) {
  const po = await one(`select * from payouts where id = $1`, [id])
  if (!po) throw new AppError(404, 'not_found', 'Payout not found')
  if (!['requested', 'approved'].includes(po.status)) throw conflict(`Payout is already ${po.status}`)
  if (useB2c) {
    if (po.status === 'approved' && po.b2cConversationId) throw conflict('B2C payment is already in progress')
    const r = await b2cPay({ phone: po.method?.phone, amount: po.amount, remarks: 'Shughuli payout', occasion: id })
    if (r.mock) return finalizePayout(po, { actor, mpesaRef: r.ref, note: note || 'Paid via B2C (mock)', via: 'b2c' })
    await exec(`update payouts set status='approved', b2c_conversation_id=$2, processed_by=$3 where id=$1`, [id, r.conversationId, actor?.id || null])
    return { ...po, status: 'approved', b2cConversationId: r.conversationId }
  }
  if (!mpesaRef || String(mpesaRef).length < 3) throw invalid('Enter the M-Pesa reference', { mpesaRef: 'Required' })
  return finalizePayout(po, { actor, mpesaRef, note, via: 'manual' })
}
export async function finalizePayout(po, { actor, mpesaRef, note, via }) {
  const row = await tx(async (t) => {
    const r = await t.one(`update payouts set status='paid', processed_by=$2, processed_at=now(), mpesa_ref=$3, note=coalesce($4, note), wallet_debited=true
      where id=$1 and status in ('requested','approved') returning *`, [po.id, actor?.id || null, mpesaRef, note])
    if (!r) throw conflict('Payout is already processed')
    await walletMove(t, po.userId, -po.amount, { kind: 'payout', note: `Payout ${mpesaRef}`, allowNegative: true })
    return r
  })
  rt.user(po.userId, 'wallet:update', {})
  await audit(null, 'payout.pay', 'payout', po.id, { amount: po.amount, mpesaRef, via }, { actor })
  await notify(po.userId, { type: 'payout', title: 'Payout sent', body: `${kes(po.amount)} was sent to your M-Pesa. Ref ${mpesaRef}.`, data: { payoutId: po.id } })
  return row
}
// Safaricom B2C result webhook body -> finalize or release the hold.
export async function processB2cResult(body) {
  const r = body?.Result
  if (!r?.ConversationID) return { handled: false }
  const po = await one(`select * from payouts where b2c_conversation_id = $1`, [r.ConversationID])
  if (!po || po.status !== 'approved') return { handled: false }
  if (Number(r.ResultCode) === 0) { await finalizePayout(po, { actor: null, mpesaRef: r.TransactionID || 'B2C' + Date.now(), note: 'Paid via B2C', via: 'b2c' }); return { handled: true, status: 'paid' } }
  await exec(`update payouts set status='requested', b2c_conversation_id=null, note=$2 where id=$1`, [po.id, 'B2C failed: ' + String(r.ResultDesc || '').slice(0, 150)])
  return { handled: true, status: 'failed' }
}

// Daily sweep for payout.shop = 'daily': one auto payout per shop per day when available >= minimum.
export async function runDailyPayouts({ force = false } = {}) {
  const s = await getSettings(true)
  if (s.payments.payout.shop !== 'daily' && !force) return { created: 0, skipped: 'not daily mode' }
  const hour = (new Date().getUTCHours() + 3) % 24
  if (!force && hour < s.payments.payout.dailyHour) return { created: 0, skipped: 'before payout hour' }
  const provs = await q(`select * from providers where status = 'approved' and type in ('shop','laundry','service')`)
  let created = 0
  for (const p of provs) {
    const done = await one(`select 1 as x from payouts where user_id = $1 and source = 'daily' and requested_at >= date_trunc('day', now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi'`, [p.userId])
    if (done) continue
    const { available } = await availableBalance(p.userId)
    if (available <= 0) continue
    if (await autoPayout(p, available, 'daily')) created++
  }
  return { created }
}
let timer = null
export function startPayoutScheduler() {
  if (timer || process.env.NODE_ENV === 'test') return
  timer = setInterval(() => runDailyPayouts().catch((e) => console.error('[daily payouts]', e.message)), 10 * 60 * 1000)
  timer.unref?.()
}

// ---------- items release at pickup ----------
// Money for goods leaves escrow when the rider confirms pickup. Idempotent via items_released_at.
export async function releaseItems(o) {
  const s = await getSettings()
  if (s.payments.release.itemsTo !== 'pickup_confirmed') return null
  if (o.leg !== 'out' || o.stops || o.laundry || o.catKind === 'service' || o.payMethod === 'cash' || o.paymentMode === 'direct') return null
  const budget = o.quote?.budget || 0
  if (!(budget > 0)) return null
  let res = null
  if (o.providerId) {
    const prov = await one('select id, user_id, tier, type, phone, payout from providers where id = $1', [o.providerId])
    const comm = Math.round((budget * pct(s, prov.tier)) / 100)
    res = await tx(async (t) => {
      const r = await t.one(`update orders set items_released_at = now(), released_items = $2, provider_earning = provider_earning + $3, platform_fee = platform_fee + $4, updated_at = now()
        where id = $1 and items_released_at is null returning id`, [o.id, budget, budget - comm, comm])
      if (!r) return null
      await walletMove(t, prov.userId, budget, { kind: 'earning', orderId: o.id, note: 'Goods sold (released at pickup)' })
      if (comm) await walletMove(t, prov.userId, -comm, { kind: 'commission', orderId: o.id, note: `${pct(s, prov.tier)}% platform commission`, allowNegative: true })
      return { userId: prov.userId, net: budget - comm }
    })
    if (res) {
      rt.user(res.userId, 'wallet:update', {})
      await notify(res.userId, { type: 'payment', title: `Payment released for ${o.id}`, body: `${kes(res.net)} is in your Shughuli wallet.`, data: { orderId: o.id } })
      if (s.payments.payout.shop === 'instant') await autoPayout(prov, res.net, 'instant')
    }
  } else if (o.riderId) {
    const rider = await one('select id, user_id from providers where id = $1', [o.riderId])
    const spent = Math.min(budget, o.actualItemsTotal ?? budget)
    const refund = budget - spent
    res = await tx(async (t) => {
      const r = await t.one(`update orders set items_released_at = now(), released_items = $2, updated_at = now() where id = $1 and items_released_at is null returning id`, [o.id, budget])
      if (!r) return null
      if (spent) await walletMove(t, rider.userId, spent, { kind: 'reimbursement', orderId: o.id, note: 'Items bought for customer' })
      if (refund) await walletMove(t, o.customerId, refund, { kind: 'refund', orderId: o.id, note: 'Unused item budget' })
      return { userId: rider.userId }
    })
    if (res) { rt.user(rider.userId, 'wallet:update', {}); if (refund) rt.user(o.customerId, 'wallet:update', {}) }
  }
  return res
}

// ---------- direct-pay confirmation ----------
export async function confirmShopPayment(o, actor, { mpesaCode } = {}) {
  if (o.paymentMode !== 'direct') throw conflict('This order is paid through Shughuli')
  if (['cancelled', 'delivered'].includes(o.status)) throw conflict('This order is already ' + o.status)
  if (mpesaCode && !/^[A-Z0-9]{10}$/.test(mpesaCode)) throw invalid('M-Pesa codes are 10 letters/digits', { mpesaCode: 'Invalid code' })
  const row = await one(`update orders set shop_payment_confirmed_at = coalesce(shop_payment_confirmed_at, now()), shop_payment_confirmed_by = $2, mpesa_code = coalesce($3, mpesa_code), updated_at = now()
    where id = $1 returning id`, [o.id, actor.id, mpesaCode || null])
  await exec('insert into order_events(order_id, status, actor_id, note) values ($1,$2,$3,$4)', [o.id, o.status, actor.id, 'Shop confirmed direct payment received'])
  await notify(o.customerId, { type: 'payment', title: `Shop received your payment (${o.id})`, body: 'Your rider can now collect the goods.', data: { orderId: o.id } })
  if (o.riderUserId) await notify(o.riderUserId, { type: 'order', title: `Payment confirmed (${o.id})`, body: 'The shop confirmed payment. You can collect the goods.', data: { orderId: o.id } })
  await emitUpdate(o.id, { silent: true })
  return row
}
