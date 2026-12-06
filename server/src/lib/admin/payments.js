import { Router } from 'express'
import { z } from 'zod'
import { q, one } from '../../db.js'
import { wrap, parse, badRequest, invalid } from '../errors.js'
import { audit } from '../audit.js'
import { getSettings, setSetting } from '../../settings.js'
import { encrypt, decrypt, mask, isMasked } from '../secrets.js'
import { getMpesaConfig, ensureCallbackSecret, callbackUrl, testConnection, initiateStk } from '../mpesa.js'
import { runDailyPayouts } from '../payflow.js'
import { normalizePhone } from '../phone.js'
import { config } from '../../config.js'
import { range, sendRows } from './util.js'

const r = Router()
const pct = z.number().min(0).max(100), money = z.number().min(0).max(10_000_000)
export const PAY_SCHEMAS = {
  payments: z.object({
    collection: z.object({ mode: z.enum(['platform', 'shop_choice']), allowSelfCollect: z.boolean(), directCommission: z.enum(['none', 'wallet_debit']), riderMayConfirmDirect: z.boolean() }).strict(),
    release: z.object({ itemsTo: z.enum(['pickup_confirmed', 'delivery']), pickupCheck: z.enum(['optional', 'either', 'code']), requireReceiptCustom: z.boolean() }).strict(),
    payout: z.object({ shop: z.enum(['instant', 'daily', 'manual']), rider: z.enum(['instant', 'request']), dailyHour: z.number().int().min(0).max(23), minShop: money, minRider: money, autoB2c: z.boolean() }).strict(),
    display: z.object({ showCommission: z.boolean(), showBreakdown: z.boolean() }).strict(),
  }).strict(),
  costs: z.object({ fuelPricePerLitre: money, kmPerLitre: z.record(z.string().regex(/^[a-z_]{2,20}$/), z.number().min(0).max(1000)), laborRatePerHour: money, maintenancePerKm: z.number().min(0).max(10000) }).strict(),
}

// ---- M-Pesa settings (secrets encrypted at rest, masked on read, only replaced when a new value is sent) ----
const SECRETS = ['consumerKey', 'consumerSecret', 'passkey']
async function view() {
  const s = (await getSettings(true)).mpesa
  const c = await getMpesaConfig()
  const url = await callbackUrl()
  const b = s.b2c || {}
  const checks = [
    { key: 'mode', ok: c.mode !== 'mock', label: `Mode is ${c.mode}${c.mode === 'mock' ? ' (no real money moves)' : ''}`, level: c.mode === 'mock' ? 'warn' : 'ok' },
    { key: 'shortcode', ok: !!c.shortcode, label: 'Shortcode (paybill/till) set' },
    { key: 'keys', ok: !!(c.consumerKey && c.consumerSecret), label: 'Consumer key and secret set' },
    { key: 'passkey', ok: !!c.passkey, label: 'STK passkey set' },
    { key: 'callback', ok: /^https:\/\//.test(config.publicUrl) && !/localhost|127\.0\.0\.1/.test(config.publicUrl), label: 'Callback URL is public HTTPS (set PUBLIC_URL)' },
    { key: 'b2c', ok: c.b2cReady, label: 'B2C payouts configured (optional)', level: c.b2cReady ? 'ok' : 'info' },
  ]
  const last = await one(`select max(updated_at) as at from payments where method = 'mpesa' and status = 'success'`)
  return {
    mode: s.mode || '', effectiveMode: c.mode, modeSource: c.source.mode, envMode: c.source.envMode, shortcode: s.shortcode || '', transactionType: s.transactionType || '', effectiveTransactionType: c.transactionType,
    consumerKey: mask(s.consumerKey), consumerSecret: mask(s.consumerSecret), passkey: mask(s.passkey),
    b2c: { shortcode: b.shortcode || '', initiatorName: b.initiatorName || '', securityCredential: mask(b.securityCredential), commandId: b.commandId || 'BusinessPayment' },
    callbackUrl: url, b2cResultUrl: url.replace('/callback/', '/b2c/result/'), checks, lastSuccessfulPaymentAt: last?.at || null,
  }
}
r.get('/payments/mpesa-settings', wrap(async (_req, res) => res.json(await view())))
const keep = (incoming, cur) => (incoming === undefined || incoming === '' || isMasked(incoming) ? cur : encrypt(incoming.trim()))
r.put('/payments/mpesa-settings', wrap(async (req, res) => {
  const b = parse(z.object({
    mode: z.enum(['', 'mock', 'sandbox', 'production']).optional(), shortcode: z.string().trim().regex(/^\d{0,10}$/, 'Digits only').optional(),
    transactionType: z.enum(['', 'CustomerPayBillOnline', 'CustomerBuyGoodsOnline']).optional(),
    consumerKey: z.string().max(200).optional(), consumerSecret: z.string().max(200).optional(), passkey: z.string().max(300).optional(),
    b2c: z.object({ shortcode: z.string().trim().regex(/^\d{0,10}$/, 'Digits only').optional(), initiatorName: z.string().trim().max(60).optional(), securityCredential: z.string().max(2000).optional(), commandId: z.enum(['BusinessPayment', 'SalaryPayment', 'PromotionPayment']).optional() }).optional(),
    clear: z.array(z.enum(['consumerKey', 'consumerSecret', 'passkey', 'b2cSecurityCredential'])).optional(),
  }), req.body)
  const cur = (await getSettings(true)).mpesa
  const cb = cur.b2c || {}
  const next = { ...cur, callbackSecret: cur.callbackSecret || encrypt((await ensureCallbackSecret()) || '') }
  if (b.mode !== undefined) next.mode = b.mode
  if (b.shortcode !== undefined) next.shortcode = b.shortcode
  if (b.transactionType !== undefined) next.transactionType = b.transactionType
  for (const k of SECRETS) next[k] = b.clear?.includes(k) ? '' : keep(b[k], cur[k])
  next.b2c = {
    shortcode: b.b2c?.shortcode ?? cb.shortcode ?? '', initiatorName: b.b2c?.initiatorName ?? cb.initiatorName ?? '', commandId: b.b2c?.commandId ?? cb.commandId ?? 'BusinessPayment',
    securityCredential: b.clear?.includes('b2cSecurityCredential') ? '' : keep(b.b2c?.securityCredential, cb.securityCredential),
  }
  if (next.mode === 'production' && !(decrypt(next.consumerKey) && decrypt(next.consumerSecret) && decrypt(next.passkey) && next.shortcode)) throw invalid('Production needs shortcode, consumer key, secret and passkey', { mode: 'Complete the credentials first' })
  await setSetting('mpesa', next, req.user.id)
  await audit(req, 'mpesa.settings', 'settings', 'mpesa', { mode: next.mode, shortcode: next.shortcode, changed: SECRETS.filter((k) => next[k] !== cur[k]) })
  res.json(await view())
}))
r.post('/payments/mpesa/test-connection', wrap(async (req, res) => {
  const out = await testConnection()
  await audit(req, 'mpesa.test_connection', 'settings', 'mpesa', { ok: out.ok })
  res.json(out)
}))
r.post('/payments/mpesa/test-stk', wrap(async (req, res) => {
  const b = parse(z.object({ phone: z.string().optional() }), req.body)
  const phone = normalizePhone(b.phone || req.user.phone)
  if (!phone) throw invalid('Enter a valid M-Pesa number', { phone: 'Invalid phone' })
  const pay = await initiateStk({ userId: req.user.id, phone, amount: 1, purpose: 'test', reference: 'TEST', description: 'Shughuli test' })
  await audit(req, 'mpesa.test_stk', 'payment', pay.id, { phone })
  res.status(201).json({ id: pay.id, status: pay.status, phone, amount: 1 })
}))
r.get('/payments/mpesa/test-stk/:id', wrap(async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) throw badRequest('Bad id')
  const p = await one(`select id, status, mpesa_receipt, result_desc from payments where id = $1 and purpose = 'test'`, [req.params.id])
  res.json(p || { status: 'unknown' })
}))
r.post('/payouts/run-daily', wrap(async (req, res) => res.json(await runDailyPayouts({ force: true }))))

// ---- where the money is ----
r.get('/payments/summary', wrap(async (req, res) => {
  const { from, to } = range(req.query)
  const held = await one(`select coalesce(sum(total - released_items), 0)::int as amount, count(*)::int as orders from orders
    where status in ('placed','accepted','ready','assigned','picked_up','on_the_way') and pay_status = 'paid' and pay_method <> 'cash'`)
  const owed = await q(`select case when p.type in ('rider','mover') then 'riders' else 'shops' end as grp, coalesce(sum(u.wallet_balance) filter (where u.wallet_balance > 0), 0)::int as amount, count(*)::int as people
    from providers p join users u on u.id = p.user_id where p.status = 'approved' group by 1`)
  const pend = await one(`select coalesce(sum(amount),0)::int as amount, count(*)::int as n from payouts where status in ('requested','approved')`)
  const rev = await one(`select coalesce(sum(platform_fee) filter (where delivered_at >= $1 and delivered_at < $2), 0)::int as period, coalesce(sum(platform_fee), 0)::int as all_time from orders where status = 'delivered'`, [from, to])
  const cash = await one(`select coalesce(sum(amount),0)::int as amount from rider_cash where status = 'owing'`)
  const direct = await one(`select count(*)::int as awaiting_confirmation, coalesce(sum(direct_items),0)::int as amount from orders where payment_mode = 'direct' and shop_payment_confirmed_at is null and status in ('placed','accepted','ready','assigned','picked_up','on_the_way')`)
  const pick = (g) => owed.find((x) => x.grp === g) || { amount: 0, people: 0 }
  res.json({ from, to, heldInEscrow: held, owedToShops: pick('shops'), owedToRiders: pick('riders'), payoutsPending: pend, platformRevenue: rev, cashOwedByRiders: cash.amount, directPayments: direct })
}))

// ---- rider operations & costs ----
async function riderOps(from, to) {
  const s = await getSettings()
  const c = s.costs
  const rows = await q(`
    select p.id, p.business_name as name, p.type,
      count(o.id)::int as trips, coalesce(sum(o.route_km), 0)::float8 as km, coalesce(sum(o.rider_earning), 0)::int as earnings,
      coalesce(sum(coalesce((o.quote->>'delivery')::int, 0) + coalesce((o.quote->>'night')::int, 0)), 0)::int as delivery_charged
    from providers p join orders o on o.rider_id = p.id and o.status = 'delivered' and o.delivered_at >= $1 and o.delivered_at < $2
    group by p.id order by trips desc`, [from, to])
  const modes = await q(`select o.rider_id as id, o.mode, coalesce(sum(o.route_km), 0)::float8 as km from orders o where o.status = 'delivered' and o.delivered_at >= $1 and o.delivered_at < $2 and o.rider_id is not null group by 1, 2`, [from, to])
  const hours = await q(`select s.provider_id as id, coalesce(sum(extract(epoch from (least(coalesce(s.ended_at, greatest(s.started_at, p.last_ping_at)), $2::timestamptz) - greatest(s.started_at, $1::timestamptz)))), 0)::float8 / 3600 as h
    from rider_sessions s join providers p on p.id = s.provider_id where s.started_at < $2 and coalesce(s.ended_at, greatest(s.started_at, p.last_ping_at)) > $1 group by 1`, [from, to])
  const hMap = new Map(hours.map((x) => [x.id, Math.max(0, x.h)]))
  const round = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d
  const fleet = {}
  const items = rows.map((x) => {
    let litres = 0, motorKm = 0
    for (const m of modes.filter((m) => m.id === x.id)) {
      const kpl = Number(c.kmPerLitre?.[m.mode] || 0)
      const f = (fleet[m.mode] ||= { mode: m.mode, km: 0, litres: 0, trips: 0 })
      f.km += m.km
      if (kpl > 0) { litres += m.km / kpl; motorKm += m.km; f.litres += m.km / kpl }
    }
    const hrs = hMap.get(x.id) || 0
    const fuel = litres * c.fuelPricePerLitre, labour = hrs * c.laborRatePerHour, maint = motorKm * c.maintenancePerKm
    const cost = fuel + labour + maint
    const net = x.deliveryCharged - cost
    return { riderId: x.id, name: x.name, type: x.type, trips: x.trips, km: round(x.km), hoursOnline: round(hrs), earnings: x.earnings, deliveryCharged: x.deliveryCharged,
      fuelLitres: round(litres, 2), fuelCost: Math.round(fuel), labourCost: Math.round(labour), maintenanceCost: Math.round(maint), totalCost: Math.round(cost), netMargin: Math.round(net), netPerTrip: x.trips ? Math.round(net / x.trips) : 0 }
  })
  for (const m of await q(`select mode, count(*)::int as n from orders where status = 'delivered' and rider_id is not null and delivered_at >= $1 and delivered_at < $2 group by 1`, [from, to])) (fleet[m.mode] ||= { mode: m.mode, km: 0, litres: 0, trips: 0 }).trips = m.n
  const energy = Object.values(fleet).map((f) => ({ ...f, km: round(f.km), litres: round(f.litres, 2), co2Kg: round(f.litres * 2.3) }))
  const tot = (k) => items.reduce((a, x) => a + x[k], 0)
  return { items, costs: c, fleetEnergy: { byMode: energy, litres: round(energy.reduce((a, x) => a + x.litres, 0), 2), km: round(energy.reduce((a, x) => a + x.km, 0)), co2Kg: round(energy.reduce((a, x) => a + x.co2Kg, 0)) },
    totals: { trips: tot('trips'), km: round(tot('km')), hoursOnline: round(tot('hoursOnline')), earnings: tot('earnings'), fuelCost: tot('fuelCost'), labourCost: tot('labourCost'), maintenanceCost: tot('maintenanceCost'), totalCost: tot('totalCost'), netMargin: tot('netMargin') } }
}
r.get('/reports/rider-ops', wrap(async (req, res) => {
  const { from, to } = range(req.query)
  const out = await riderOps(from, to)
  sendRows(req, res, 'report-rider-ops', out.items, { from, to, costs: out.costs, fleetEnergy: out.fleetEnergy, totals: out.totals })
}))

export default r
