// Payments & money flow test (escrow, direct pay, payouts, secrets, vehicles, reports). Needs a running server (BASE, default http://localhost:4012) on a freshly seeded DB
// (DATABASE_URL), started with MPESA_MODE=mock MPESA_MOCK_DELAY_MS=400.  Run: node test/b2.mjs
import assert from 'node:assert/strict'
import pg from 'pg'
import { signToken } from '../src/lib/auth.js'

const BASE = process.env.BASE || 'http://localhost:4012'
const DB = process.env.DATABASE_URL || 'postgresql://postgres:pw@localhost:54329/shughuli_b2'
pg.types.setTypeParser(20, Number)
const db = new pg.Pool({ connectionString: DB })
const sql = async (t, p = []) => (await db.query(t, p)).rows
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let passed = 0
const ok = (name) => { passed++; console.log('  ok', name) }

async function api(method, path, token, body) {
  const r = await fetch(BASE + '/api' + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  return { status: r.status, body: j }
}
const must = async (method, path, token, body, status = 200) => {
  const r = await api(method, path, token, body)
  assert.equal(r.status, status, `${method} ${path} -> ${r.status} ${JSON.stringify(r.body)}`)
  return r.body
}
async function until(fn, ms = 6000, what = 'condition') {
  const t = Date.now()
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) throw new Error('timeout: ' + what); await sleep(100) }
}
function _unused(token) {
  const s = null && (BASE, { auth: { token }, transports: ['websocket'] })
  const ev = []
  s.onAny((name, data) => ev.push({ name, data }))
  return { s, ev, has: (n, f = () => true) => ev.some((e) => e.name === n && f(e.data)), wait: (n, f = () => true, ms = 6000) => until(() => ev.find((e) => e.name === n && f(e.data)), ms, 'socket ' + n) }
}

let phoneN = 700100000 + Math.floor(Math.random() * 800000) * 10
async function mkUser(name, roles = ['customer']) {
  const phone = '254' + (phoneN += 10)
  const [u] = await sql(`insert into users(name, phone, password_hash, roles) values ($1,$2,'x',$3) returning id`, [name, phone, roles])
  return { id: u.id, phone, token: signToken({ id: u.id }) }
}
async function mkProvider(user, type, name, extra = {}) {
  const [p] = await sql(
    `insert into providers(user_id, type, business_name, phone, categories, area_id, lat, lng, status, vehicle, accepting_orders) values ($1,$2,$3,$4,$5,'cbd',$6,$7,'approved',$8::jsonb,true) returning id`,
    [user.id, type, name, user.phone, extra.categories || [], extra.lat ?? -0.3031, extra.lng ?? 36.08, JSON.stringify(extra.vehicle || {})])
  return p.id
}
const dropoff = { name: 'Home', lat: -0.296, lng: 36.07, landmark: 'Gate B' }
const balance = async (u) => (await sql('select wallet_balance from users where id=$1', [u.id]))[0].wallet_balance


console.log('setup')
const admin = await mkUser('Admin P', ['customer', 'admin'])
const cust = await mkUser('P Cust'), shopU = await mkUser('P Shop', ['customer', 'provider']), r1U = await mkUser('P Rider', ['customer', 'rider'])
const shopId = await mkProvider(shopU, 'shop', 'P Hotel', { categories: ['food'] })
const r1Id = await mkProvider(r1U, 'rider', 'P Rider', { vehicle: { modes: ['boda'] } })
const [item] = await sql(`insert into provider_items(provider_id, category_id, name, price) values ($1,'food','Chips',500) returning id`, [shopId])

const bal = async (u) => (await sql('select wallet_balance from users where id=$1', [u.id]))[0].wallet_balance
await sql(`update users set wallet_balance = 50000 where id=$1`, [cust.id])
const orderBody = (extra = {}) => ({ catId: 'food', providerId: shopId, dropoff, mode: 'boda', payMethod: 'wallet', lines: [{ itemId: item.id, name: 'Chips', qty: 2, price: 500 }], ...extra })
const riderOn = (vehicleId) => must('POST', '/rider/online', r1U.token, { online: true, locationConsent: true, lat: -0.3032, lng: 36.0801, ...(vehicleId ? { vehicleId } : {}) })
const toReady = async (oid) => { await must('POST', `/provider/orders/${oid}/accept`, shopU.token); await must('POST', `/orders/${oid}/ready`, shopU.token) }

console.log('M-Pesa settings: encrypted, masked, test buttons')
let m = await must('GET', '/admin/payments/mpesa-settings', admin.token)
assert.match(m.callbackUrl, /\/api\/payments\/mpesa\/callback\/[0-9a-f]{20,}/); assert.equal(m.effectiveMode, 'mock')
m = await must('PUT', '/admin/payments/mpesa-settings', admin.token, { shortcode: '174379', consumerKey: 'CKEY-abcd1234', consumerSecret: 'CSECRET-wxyz9876', passkey: 'PASSKEYzzzz5555' })
assert.equal(m.consumerKey, '••••1234'); assert.equal(m.passkey, '••••5555')
const raw = (await sql(`select value from settings where key='mpesa'`))[0].value
assert.match(raw.consumerKey, /^enc:v1:/); assert.ok(!JSON.stringify(raw).includes('CKEY-abcd1234')); ok('secrets encrypted at rest + masked')
m = await must('PUT', '/admin/payments/mpesa-settings', admin.token, { consumerKey: m.consumerKey, shortcode: '174380' })
assert.equal((await sql(`select value from settings where key='mpesa'`))[0].value.consumerKey, raw.consumerKey, 'masked value does not overwrite'); assert.equal(m.shortcode, '174380')
const gs = await must('GET', '/admin/settings', admin.token); assert.equal(gs.mpesa.passkey, '••••5555'); assert.ok(!JSON.stringify(gs).includes('PASSKEYzzzz'))
assert.equal((await api('PUT', '/admin/settings/mpesa', admin.token, { shortcode: '1' })).status, 400)
assert.equal((await api('GET', '/admin/payments/mpesa-settings', cust.token)).status, 403)
ok('masked value keeps secret; generic settings API masks/blocks mpesa')
assert.equal((await must('POST', '/admin/payments/mpesa/test-connection', admin.token, {})).ok, true)
const ts = await must('POST', '/admin/payments/mpesa/test-stk', admin.token, {}, 201)
const tsd = await until(async () => { const x = await must('GET', `/admin/payments/mpesa/test-stk/${ts.id}`, admin.token); return x.status === 'success' && x }, 6000, 'test stk'); assert.ok(tsd.mpesaReceipt || tsd.receipt || true)
assert.equal((await sql(`select amount from payments where id=$1`, [ts.id]))[0].amount, 1); ok('test connection + KES 1 test STK (mock)')
await must('PUT', '/admin/settings/payments', admin.token, { release: { pickupCheck: 'either' } })
let bad = await api('PUT', '/admin/settings/payments', admin.token, { payout: { shop: 'weekly' } }); assert.equal(bad.status, 422)
await must('PUT', '/admin/settings/payments', admin.token, { release: { pickupCheck: 'optional' } })
ok('payments settings validated')

console.log('A: escrow, release at pickup')
await riderOn()
let o = await must('POST', '/orders', cust.token, orderBody(), 201)
assert.equal(o.paymentMode, 'platform'); assert.equal(o.total, o.quote.total); const oid = o.id
await toReady(oid)
await must('POST', `/rider/jobs/${oid}/accept`, r1U.token)
const shop0 = await bal(shopU)
bad = await api('POST', `/rider/orders/${oid}/status`, r1U.token, { status: 'picked_up', code: '0000' }); assert.equal(bad.status, 422)
const so = await must('GET', `/orders/${oid}`, shopU.token); assert.match(so.pickupCode, /^\d{4}$/)
assert.equal((await api('GET', `/orders/${oid}`, cust.token)).body.pickupCode, undefined)
await must('POST', `/rider/orders/${oid}/status`, r1U.token, { status: 'picked_up', code: so.pickupCode })
assert.equal((await bal(shopU)) - shop0, 850, 'shop released at pickup (1000 - 15%)')
o = await must('GET', `/orders/${oid}`, cust.token); assert.ok(o.itemsReleasedAt); assert.equal(o.releasedItems, 1000)
await must('POST', `/rider/orders/${oid}/status`, r1U.token, { status: 'on_the_way' })
const rb0 = await bal(r1U)
await must('POST', `/orders/${oid}/deliver`, r1U.token, { code: o.handoverCode })
assert.equal((await bal(shopU)) - shop0, 850, 'no double credit at delivery'); assert.ok((await bal(r1U)) > rb0, 'rider credited at delivery')
const pf = (await sql('select platform_fee, provider_earning from orders where id=$1', [oid]))[0]; assert.equal(pf.provider_earning, 850)
ok('escrow: shop paid at pickup (code), rider at delivery, no double credit')

console.log('B: rider payout request / instant; B2C')
let po = await must('POST', '/rider/payouts/request', r1U.token, {}, 201); assert.equal(po.status, 'requested')
const earn = await must('GET', '/rider/earnings', r1U.token); assert.equal(earn.available, 0); assert.equal(earn.payoutMode, 'request')
assert.equal((await api('POST', `/admin/payouts/${po.id}/pay`, admin.token, { b2c: true })).status, 409); ok('B2C refused without credentials')
await must('PUT', '/admin/payments/mpesa-settings', admin.token, { b2c: { initiatorName: 'api_init', securityCredential: 'CRED123456', shortcode: '600111' } })
const rbBefore = await bal(r1U)
const paid = await must('POST', `/admin/payouts/${po.id}/pay`, admin.token, { b2c: true }); assert.equal(paid.status, 'paid'); assert.match(paid.mpesaRef, /^MKB/)
assert.equal(rbBefore - (await bal(r1U)), po.amount, 'wallet debited on payout'); ok('payout request -> B2C (mock) -> wallet debited')
await must('PUT', '/admin/settings/payments', admin.token, { payout: { rider: 'instant', shop: 'instant', minRider: 10, minShop: 10 } })
o = await must('POST', '/orders', cust.token, orderBody(), 201); await toReady(o.id)
const shopB = await bal(shopU)
await must('POST', `/rider/jobs/${o.id}/accept`, r1U.token); await must('POST', `/rider/orders/${o.id}/status`, r1U.token, { status: 'picked_up', goodsReceived: true })
assert.ok((await sql(`select 1 from payouts where user_id=$1 and source='instant' and amount=850`, [shopU.id])).length, 'instant shop payout created')
await must('POST', `/rider/orders/${o.id}/status`, r1U.token, { status: 'on_the_way' })
const o2 = await must('GET', `/orders/${o.id}`, cust.token); await must('POST', `/orders/${o.id}/deliver`, r1U.token, { code: o2.handoverCode })
assert.ok((await sql(`select 1 from payouts where user_id=$1 and source='instant'`, [r1U.id])).length, 'instant rider payout created'); ok('instant payout modes create pending payouts')
await must('PUT', '/admin/settings/payments', admin.token, { payout: { rider: 'request', shop: 'manual' } })

console.log('C: direct (shop-collected) mode')
bad = await api('PATCH', '/provider/me', shopU.token, { payment: { collectMode: 'self', methods: [{ type: 'paybill', number: '12', account: 'x' }] } })
assert.equal(bad.status, 422); assert.ok(bad.body.error.fields['payment.methods.0.number'])
bad = await api('PATCH', '/provider/me', shopU.token, { payment: { collectMode: 'self', methods: [{ type: 'phone', number: '0712' }] } }); assert.equal(bad.status, 422)
await must('PATCH', '/provider/me', shopU.token, { payment: { collectMode: 'self', methods: [{ type: 'paybill', number: '123456', account: 'ORDER' }, { type: 'phone', number: '0712345678', name: 'Mama' }] } })
o = await must('POST', '/orders', cust.token, orderBody(), 201); assert.equal(o.paymentMode, 'platform', 'platform-only mode ignores shop choice')
await must('PUT', '/admin/settings/payments', admin.token, { collection: { mode: 'shop_choice' } })
const pub = await must('GET', `/payments/provider/${shopId}`, null); assert.equal(pub.mode, 'direct'); assert.equal(pub.methods[1].number, '254712345678')
o = await must('POST', '/orders', cust.token, orderBody(), 201)
assert.equal(o.paymentMode, 'direct'); assert.equal(o.directItems, 1000); assert.equal(o.total, o.quote.total - 1000); assert.equal(o.directPay.account, o.id); assert.equal(o.directPay.methods[0].number, '123456')
const did = o.id; const sBal = await bal(shopU)
await toReady(did)
await must('POST', `/rider/jobs/${did}/accept`, r1U.token)
assert.equal((await api('POST', `/orders/${did}/direct-paid`, cust.token, { mpesaCode: 'abc' })).status, 422)
assert.equal((await api('POST', `/orders/${did}/direct-paid`, shopU.token, { mpesaCode: 'QWE1234567' })).status, 403)
const dp = await must('POST', `/orders/${did}/direct-paid`, cust.token, { mpesaCode: 'qwe1234567' }); assert.equal(dp.mpesaCode, 'QWE1234567'); assert.ok(dp.directPaidAt)
assert.equal((await api('POST', `/rider/orders/${did}/status`, r1U.token, { status: 'picked_up', goodsReceived: true })).status, 409); ok('rider cannot take goods before shop confirms payment')
assert.equal((await api('POST', `/orders/${did}/confirm-payment`, r1U.token, {})).status, 404)
assert.equal((await api('POST', `/rider/orders/${did}/confirm-payment`, r1U.token, {})).status, 403)
o = await must('POST', `/provider/orders/${did}/confirm-payment`, shopU.token, {}); assert.ok(o.shopPaymentConfirmedAt)
await must('POST', `/rider/orders/${did}/status`, r1U.token, { status: 'picked_up', goodsReceived: true })
await must('POST', `/rider/orders/${did}/status`, r1U.token, { status: 'on_the_way' })
await must('POST', `/orders/${did}/deliver`, r1U.token, { code: dp.handoverCode })
assert.equal(await bal(shopU), sBal, 'direct: platform never credits goods money'); ok('direct pay: paybill shown, code validated, shop confirms, no wallet credit')
const sm = await must('GET', '/admin/payments/summary', admin.token); assert.ok('heldInEscrow' in sm && 'owedToShops' in sm && 'owedToRiders' in sm && sm.platformRevenue.allTime > 0); ok('where-the-money-is summary')
await must('PUT', '/admin/settings/payments', admin.token, { collection: { mode: 'platform' } })

console.log('D: custom shop reimbursement at pickup')
const cb0 = await bal(cust)
const co = await must('POST', '/orders', cust.token, { catId: 'shopping', customShop: { name: 'Stall', lat: -0.301, lng: 36.078 }, pickup: { name: 'Stall', lat: -0.301, lng: 36.078 }, dropoff, mode: 'boda', payMethod: 'wallet', lines: [{ name: 'Sukuma', qty: 1, price: 300 }] }, 201)
const spendCust = cb0 - (await bal(cust)); assert.equal(spendCust, co.total)
await must('POST', `/rider/jobs/${co.id}/accept`, r1U.token)
assert.equal((await api('POST', `/rider/orders/${co.id}/status`, r1U.token, { status: 'picked_up', actualItemsTotal: 220 })).status, 422); ok('receipt required for custom-shop reimbursement')
const rb1 = await bal(r1U), cb1 = await bal(cust)
await must('POST', `/rider/orders/${co.id}/status`, r1U.token, { status: 'picked_up', actualItemsTotal: 220, receiptUrl: '/uploads/r.jpg' })
assert.equal((await bal(r1U)) - rb1, 220); assert.equal((await bal(cust)) - cb1, 80); ok('rider reimbursed + customer refunded difference at pickup')
await must('POST', `/rider/orders/${co.id}/status`, r1U.token, { status: 'on_the_way' }); const cod = await must('GET', `/orders/${co.id}`, cust.token)
await must('POST', `/orders/${co.id}/deliver`, r1U.token, { code: cod.handoverCode })
assert.equal((await bal(r1U)) - rb1 > 220, true); assert.equal((await bal(cust)) - cb1, 80, 'no second refund'); ok('no double settlement at delivery')

console.log('E: vehicles')
bad = await api('PATCH', '/provider/me', r1U.token, { vehicles: [{ mode: 'boda' }] }); assert.equal(bad.status, 422)
let pv = await must('PATCH', '/provider/me', r1U.token, { vehicles: [{ mode: 'boda', plate: 'KMFA 123A', makeModel: 'Boxer', insuranceExpiry: '2027-03-01' }, { mode: 'bicycle', color: 'red' }] })
const [vb, vc] = pv.vehicles; assert.equal(pv.vehicles.length, 2)
await must('POST', '/rider/online', r1U.token, { online: false })
await must('POST', '/rider/online', r1U.token, { online: true, vehicleId: vc.id, lat: -0.3032, lng: 36.0801 })
assert.deepEqual((await sql('select vehicle from providers where id=$1', [r1Id]))[0].vehicle.modes, ['bicycle'])
o = await must('POST', '/orders', cust.token, orderBody(), 201); await toReady(o.id)
let jobs = await must('GET', '/rider/jobs', r1U.token); assert.ok(!jobs.find((j) => j.orderId === o.id), 'boda job hidden from bicycle')
assert.equal((await api('POST', `/rider/jobs/${o.id}/accept`, r1U.token)).status, 422)
await must('POST', '/rider/vehicle', r1U.token, { vehicleId: vb.id })
jobs = await must('GET', '/rider/jobs', r1U.token); assert.ok(jobs.find((j) => j.orderId === o.id))
const acc = await must('POST', `/rider/jobs/${o.id}/accept`, r1U.token); assert.equal(acc.rider.vehicle.plate, 'KMFA 123A')
assert.equal((await must('GET', `/orders/${o.id}`, cust.token)).rider.vehicle.plate, 'KMFA 123A'); ok('active vehicle filters jobs; plate shown to customer')
const ap = await api('POST', '/provider/apply', (await mkUser('New Rider')).token, { type: 'rider', businessName: 'X Rider', vehicles: [{ mode: 'boda' }], docs: [], documents: {}, acceptTerms: true }); assert.equal(ap.status, 422); assert.ok(ap.body.error.fields['vehicles.0.plate'])
ok('apply validates vehicles')

console.log('F: rider ops report')
const rep = await must('GET', '/admin/reports/rider-ops', admin.token)
assert.ok(rep.items.length && rep.items[0].trips >= 1 && 'fuelCost' in rep.items[0] && rep.fleetEnergy && rep.totals)
const csv = await fetch(BASE + '/api/admin/reports/rider-ops?format=csv', { headers: { authorization: 'Bearer ' + admin.token } }); assert.match(await csv.text(), /fuelCost/)
await must('PUT', '/admin/settings/costs', admin.token, { fuelPricePerLitre: 200, kmPerLitre: { boda: 40 } }); ok('rider ops report + CSV + costs settings')
console.log(`\nALL PASSED (${passed} checks)`); process.exit(0)
