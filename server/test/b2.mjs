// Orders / dispatch / payments / wallet lifecycle test. Needs a running server (BASE, default http://localhost:4012) on a freshly seeded DB
// (DATABASE_URL), started with MPESA_MODE=mock MPESA_MOCK_DELAY_MS=400.  Run: node test/b2.mjs
import assert from 'node:assert/strict'
import pg from 'pg'
import { io } from 'socket.io-client'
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
function sock(token) {
  const s = io(BASE, { auth: { token }, transports: ['websocket'] })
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
// riders in this suite sit ~1.2 km from the laundry: widen the pickup radius (the 1 km default is covered by b4)
await sql(`insert into settings(key, value) values ('orders', '{"dispatchRadiusKm": 8}'::jsonb) on conflict (key) do update set value = settings.value || excluded.value`)
const cust = await mkUser('Cust One'), cust2 = await mkUser('Cust Two')
const shopU = await mkUser('Shop Owner', ['customer', 'provider']), launU = await mkUser('Laundry Owner', ['customer', 'provider'])
const r1U = await mkUser('Rider One', ['customer', 'rider']), r2U = await mkUser('Rider Two', ['customer', 'rider'])
const shopId = await mkProvider(shopU, 'shop', 'Mama Ntilie Hotel', { categories: ['food'] })
const launId = await mkProvider(launU, 'laundry', 'Sparkle Laundry', { categories: ['laundry'], lat: -0.31, lng: 36.09 })
const r1Id = await mkProvider(r1U, 'rider', 'Rider One', { vehicle: { modes: ['boda'] } })
const r2Id = await mkProvider(r2U, 'rider', 'Rider Two', { vehicle: { modes: ['boda'] }, lat: null })
const [item] = await sql(`insert into provider_items(provider_id, category_id, name, price) values ($1,'food','Chips kuku',500) returning id`, [shopId])
const [litem] = await sql(`insert into provider_items(provider_id, category_id, name, price) values ($1,'laundry','Wash & fold (bag)',800) returning id`, [launId])

const custS = sock(cust.token), r1S = sock(r1U.token), r2S = sock(r2U.token), shopSock = sock(shopU.token)
await Promise.all([custS, r1S, r2S, shopSock].map((x) => until(() => x.s.connected, 4000, 'socket connect')))
await until(async () => (await new Promise((res) => r1S.s.emit('rider:join', {}, res))).ok, 3000, 'rider:join')
await new Promise((res) => r2S.s.emit('rider:join', {}, res))
ok('sockets connected')

console.log('rider online / consent / ping')
let r = await api('POST', '/rider/online', r1U.token, { online: true })
assert.equal(r.status, 422); assert.ok(r.body.error.fields.locationConsent); ok('online without consent -> 422')
r = await api('POST', '/rider/ping', r1U.token, { lat: -0.3, lng: 36.08 }); assert.equal(r.status, 409); ok('ping while offline -> 409')
r = await api('POST', '/rider/online', cust.token, { online: true }); assert.equal(r.status, 403); ok('non-rider -> 403')
await must('POST', '/rider/online', r1U.token, { online: true, locationConsent: true, lat: -0.302, lng: 36.081 })
await must('POST', '/rider/online', r2U.token, { online: true, locationConsent: true, lat: -0.305, lng: 36.085 })
assert.equal((await sql('select location_consent from users where id=$1', [r1U.id]))[0].location_consent, true)
await sleep(800)
await must('POST', '/rider/ping', r1U.token, { lat: -0.3025, lng: 36.0815, heading: 90, speed: 4 })
assert.ok((await sql('select last_lat from users where id=$1', [r1U.id]))[0].last_lat)
ok('riders online with consent; ping stored')

console.log('A: shop order, mpesa, full lifecycle')
const order = await must('POST', '/orders', cust.token, {
  catId: 'food', providerId: shopId, dropoff, mode: 'boda', payMethod: 'mpesa', lines: [{ itemId: item.id, name: 'Chips kuku', qty: 2, price: 1 }],
}, 201)
assert.equal(order.status, 'pending_payment'); assert.equal(order.itemsTotal, 1000, 'server price wins'); assert.ok(order.payment?.id); assert.match(order.handoverCode, /^\d{4}$/)
const oid = order.id
const pay = await until(async () => { const p = await must('GET', `/payments/${order.payment.id}`, cust.token); return p.status === 'success' && p }, 6000, 'mock mpesa success')
assert.ok(pay.receipt)
assert.equal((await api('GET', `/payments/${order.payment.id}`, cust2.token)).status, 404)
await custS.wait('order:update', (d) => d.id === oid && d.status === 'placed')
let o = await must('GET', `/orders/${oid}`, cust.token)
assert.equal(o.status, 'placed'); assert.equal(o.payStatus, 'paid'); assert.equal(o.providerStatus, 'pending')
ok('priced server-side; mock M-Pesa -> placed; pay privacy')
await shopSock.wait('notification', (n) => /New order/.test(n.title)); ok('provider notified of new order')

assert.equal((await api('POST', `/orders/${oid}/accept`, cust.token)).status, 403); ok('customer cannot accept')
o = await must('POST', `/provider/orders/${oid}/accept`, shopU.token); assert.equal(o.status, 'accepted')
assert.equal((await api('POST', `/orders/${oid}/accept`, shopU.token)).status, 409); ok('double accept by provider -> 409')
assert.equal((await api('POST', `/rider/jobs/${oid}/accept`, r1U.token)).status, 409); ok('rider cannot accept before ready')
o = await must('POST', `/orders/${oid}/ready`, shopU.token); assert.equal(o.status, 'ready')
await r1S.wait('job:new', (j) => j.orderId === oid); await r2S.wait('job:new', (j) => j.orderId === oid)
const jobs = await must('GET', '/rider/jobs', r1U.token)
assert.ok(jobs.find((j) => j.orderId === oid) && jobs[0].distanceKm != null); assert.equal(typeof jobs[0].earning, 'number')
ok('job:new to both riders; /rider/jobs lists it')

const [a1, a2] = await Promise.all([api('POST', `/rider/jobs/${oid}/accept`, r1U.token), api('POST', `/rider/jobs/${oid}/accept`, r2U.token)])
assert.deepEqual([a1.status, a2.status].sort(), [200, 409], 'exactly one winner: ' + [a1.status, a2.status])
const winU = a1.status === 200 ? r1U : r2U, winId = a1.status === 200 ? r1Id : r2Id, winS = a1.status === 200 ? r1S : r2S, loseS = a1.status === 200 ? r2S : r1S
await loseS.wait('job:taken', (j) => j.orderId === oid)
ok('double accept: one 200, one 409, job:taken broadcast')
assert.equal((await sql('select rider_id from orders where id=$1', [oid]))[0].rider_id, winId)
assert.equal((await api('POST', `/rider/orders/${oid}/status`, loseS === r1S ? r1U.token : r2U.token, { status: 'picked_up' })).status, 404); ok("loser can't progress job")

assert.equal((await api('POST', `/rider/orders/${oid}/status`, winU.token, { status: 'on_the_way' })).status, 409); ok('cannot skip picked_up')
const provBefore = await balance(shopU) // goods money is released to the shop at pickup (payments.release.itemsTo)
await must('POST', `/rider/orders/${oid}/status`, winU.token, { status: 'picked_up' })
await must('POST', `/rider/orders/${oid}/status`, winU.token, { status: 'on_the_way' })
await sleep(800)
await must('POST', '/rider/ping', winU.token, { lat: -0.299, lng: 36.075, heading: 180, speed: 5 })
const pos = await custS.wait('rider:pos', (p) => p.orderId === oid)
assert.equal(pos.data.lat, -0.299); assert.equal(pos.data.heading, 180)
assert.equal((await sql('select count(*)::int n from rider_pings where order_id=$1', [oid]))[0].n, 1)
ok('rider ping -> rider:pos to customer + rider_pings row')
const active = await must('GET', '/rider/active', winU.token); assert.equal(active.length, 1); assert.equal(active[0].customer.name, 'Cust One'); assert.equal(active[0].handoverCode, undefined)
ok('/rider/active (no handover code leaked)')

let bad = await api('POST', `/orders/${oid}/deliver`, winU.token, { code: '0000' === order.handoverCode ? '1111' : '0000' })
assert.equal(bad.status, 422); assert.equal((await sql('select status from orders where id=$1', [oid]))[0].status, 'on_the_way')
bad = await api('POST', `/orders/${oid}/deliver`, winU.token, {}); assert.equal(bad.status, 422)
ok('wrong / missing handover code -> 422, order unchanged')
assert.equal((await api('POST', `/orders/${oid}/deliver`, cust.token, { code: order.handoverCode })).status, 403); ok('customer cannot self-deliver')
const ridBefore = await balance(winU)
o = await must('POST', `/orders/${oid}/deliver`, winU.token, { code: order.handoverCode })
assert.equal(o.status, 'delivered')
const gross = 1000, pComm = Math.round(gross * 0.15)
assert.equal(await balance(shopU) - provBefore, gross - pComm, 'provider credited goods minus 15%')
const rGross = o.quote.delivery + o.quote.night, rComm = Math.round(rGross * 0.15)
assert.equal(await balance(winU) - ridBefore, rGross - rComm, 'rider credited delivery minus commission')
const led = await sql(`select kind, amount from ledger where order_id=$1 order by id`, [oid])
assert.deepEqual(led.map((l) => l.kind).sort(), ['commission', 'commission', 'earning', 'earning'])
const evs = (await sql('select status from order_events where order_id=$1 order by id', [oid])).map((e) => e.status)
assert.deepEqual(evs, ['pending_payment', 'placed', 'accepted', 'ready', 'assigned', 'picked_up', 'on_the_way', 'delivered'])
assert.equal((await api('POST', `/orders/${oid}/deliver`, winU.token, { code: order.handoverCode })).status, 409); ok('delivered once; ledger + commission by tier; events complete; re-deliver 409')
await custS.wait('order:update', (d) => d.id === oid && d.status === 'delivered')
const earn = await must('GET', '/rider/earnings', winU.token); assert.equal(earn.jobs, 1); assert.equal(earn.total, rGross - rComm)
const pearn = await must('GET', '/provider/earnings', shopU.token); assert.equal(pearn.total, gross - pComm)
ok('earnings endpoints')
await must('POST', `/orders/${oid}/review`, cust.token, { rating: 5, comment: 'Hot chips', riderRating: 4 }, 201)
assert.equal((await api('POST', `/orders/${oid}/review`, cust.token, { rating: 5 })).status, 409)
const prov = (await sql('select rating_avg, rating_count from providers where id=$1', [shopId]))[0]; assert.equal(prov.rating_count, 1); assert.equal(Number(prov.rating_avg), 5)
ok('review updates rating; duplicate review rejected')

console.log('B: cash errand with rider-fronted budget')
await sleep(800)
const cashO = await must('POST', '/orders', cust.token, { catId: 'shopping', customShop: { name: 'Wakulima stall', lat: -0.301, lng: 36.078 }, pickup: { name: 'Wakulima', lat: -0.301, lng: 36.078 }, dropoff, mode: 'boda', payMethod: 'cash', lines: [{ name: 'Sukuma', qty: 1, price: 300 }] }, 201)
assert.equal(cashO.status, 'ready'); assert.equal(cashO.payStatus, 'cod')
await winS.wait('job:new', (j) => j.orderId === cashO.id)
const wallBefore = await balance(cust)
await must('POST', `/rider/jobs/${cashO.id}/accept`, winU.token)
assert.equal((await api('POST', `/rider/orders/${cashO.id}/status`, winU.token, { status: 'picked_up', actualItemsTotal: 999 })).status, 422); ok('spend over budget rejected')
await must('POST', `/rider/orders/${cashO.id}/status`, winU.token, { status: 'picked_up', actualItemsTotal: 200 })
const rc = await must('GET', `/orders/${cashO.id}`, winU.token); assert.equal(rc.cashToCollect, cashO.total - 100)
await must('POST', `/rider/orders/${cashO.id}/status`, winU.token, { status: 'on_the_way' })
const done = await must('POST', `/rider/orders/${cashO.id}/status`, winU.token, { status: 'delivered', code: cashO.handoverCode })
assert.equal(done.status, 'delivered')
const owed = (await sql('select amount, status from rider_cash where order_id=$1', [cashO.id]))[0]
assert.equal(owed.status, 'owing'); assert.equal(owed.amount, (cashO.total - 100) - done.earning - 200, 'cash owed = collected - rider earning - money spent')
assert.equal(await balance(cust), wallBefore, 'cash order leaves customer wallet untouched')
ok('cash order records rider cash owed')

console.log('C: M-Pesa cancelled by user, retry via /payments/mpesa/stk, wrong-secret callback')
const failO = await must('POST', '/orders', cust2.token, { catId: 'parcels', pickup: { name: 'A', lat: -0.3, lng: 36.08 }, dropoff, mode: 'boda', payMethod: 'mpesa', phone: '0700000000' }, 201)
await until(async () => (await must('GET', `/payments/${failO.payment.id}`, cust2.token)).status === 'cancelled', 6000, 'mock cancel')
o = await must('GET', `/orders/${failO.id}`, cust2.token); assert.equal(o.status, 'pending_payment'); assert.equal(o.payStatus, 'failed')
const retry = await must('POST', '/payments/mpesa/stk', cust2.token, { orderId: failO.id, phone: '0712345678' }, 201)
const again = await must('POST', '/payments/mpesa/stk', cust2.token, { orderId: failO.id })
assert.equal(again.id, retry.id); assert.equal(again.reused, true)
await until(async () => (await must('GET', `/orders/${failO.id}`, cust2.token)).status === 'ready', 6000, 'retry paid -> auto dispatch')
assert.equal((await api('POST', `/payments/mpesa/stk`, cust.token, { orderId: failO.id })).status, 404)
assert.equal((await api('POST', '/payments/mpesa/callback/wrong', null, { Body: {} })).status, 403)
assert.equal((await api('POST', '/payments/mpesa/callback/dev-callback-secret', null, { Body: { stkCallback: { CheckoutRequestID: 'nope', ResultCode: 0 } } })).status, 200)
ok('cancel -> retry -> paid -> dispatched; callback secret validated')
await must('POST', `/orders/${failO.id}/cancel`, cust2.token, { reason: 'changed mind' })
assert.equal((await must('GET', `/orders/${failO.id}`, cust2.token)).status, 'cancelled')
assert.equal(await balance(cust2), failO.total, 'paid mpesa order refunded to wallet on cancel'); ok('cancel ready order -> refund to wallet')

console.log('D: wallet top-up, wallet order, cancel after assignment blocked, return-leg laundry')
const tp = await must('POST', '/wallet/topup', cust.token, { amount: 6000 }, 201)
assert.equal((await api('POST', '/wallet/topup', cust.token, { amount: 5 })).status, 422)
await until(async () => (await must('GET', `/payments/${tp.id}`, cust.token)).status === 'success', 6000, 'topup')
const w0 = await must('GET', '/wallet', cust.token); assert.equal(w0.balance, await balance(cust)); assert.ok(w0.ledger.find((l) => l.kind === 'topup' && l.amount === 6000))
ok('wallet top-up via mock M-Pesa')

const poor = await must('POST', '/orders', cust2.token, { catId: 'parcels', pickup: { name: 'A', lat: -0.3, lng: 36.08 }, dropoff, mode: 'boda', payMethod: 'wallet' }, 201)
assert.equal(poor.status, 'ready') // cust2 holds the refund from the cancelled order, so the wallet covers it
await must('POST', `/orders/${poor.id}/cancel`, cust2.token, {})
const w2 = await sql(`select count(*)::int n from ledger where order_id=$1`, [poor.id]); assert.equal(w2[0].n, 2); ok('wallet order paid + cancelled -> debit and refund ledger rows')
const broke = await mkUser('Broke')
const nope = await must('POST', '/orders', broke.token, { catId: 'parcels', pickup: { name: 'A', lat: -0.3, lng: 36.08 }, dropoff, mode: 'boda', payMethod: 'wallet' }, 201)
assert.equal(nope.status, 'pending_payment'); assert.match(nope.paymentError, /Wallet/); ok('wallet too low -> pending_payment + paymentError')

const lo = await must('POST', '/orders', cust.token, {
  catId: 'laundry', providerId: launId, pickup: { name: 'Home', lat: -0.296, lng: 36.07 }, dropoff: { name: 'Sparkle', lat: -0.31, lng: 36.09 }, mode: 'boda', payMethod: 'wallet',
  lines: [{ itemId: litem.id, name: 'Wash & fold (bag)', qty: 2, price: 800 }], laundry: { speed: 'standard', returnMode: 'auto', returnTo: dropoff },
}, 201)
assert.equal(lo.status, 'placed'); assert.equal(lo.providerStatus, 'pending')
await must('POST', `/orders/${lo.id}/accept`, launU.token)
o = await must('GET', `/orders/${lo.id}`, cust.token); assert.equal(o.status, 'ready'); ok('laundry accepted -> straight to rider dispatch')
await must('POST', `/rider/jobs/${lo.id}/accept`, winU.token)
assert.equal((await api('POST', `/orders/${lo.id}/cancel`, cust.token, {})).status, 409); ok('customer cancel after assignment -> 409')
assert.equal((await api('POST', `/rider/orders/${lo.id}/status`, winU.token, { status: 'picked_up' })).status, 422); ok('laundry pickup needs handover code')
await must('POST', `/rider/orders/${lo.id}/status`, winU.token, { status: 'picked_up', code: lo.handoverCode })
await must('POST', `/rider/orders/${lo.id}/status`, winU.token, { status: 'on_the_way' })
o = await must('POST', `/rider/orders/${lo.id}/status`, winU.token, { status: 'delivered' })
assert.equal(o.status, 'delivered'); assert.equal(o.laundry.stage, 'at_laundry')
assert.equal((await api('POST', `/orders/${lo.id}/return`, cust.token, {})).status, 409); ok('return refused before laundry is ready')
const launBefore = await balance(launU)
await must('POST', `/orders/${lo.id}/ready`, launU.token)
assert.equal(await balance(launU) - launBefore, 1600 - Math.round(1600 * 0.15), 'laundry service money credited at ready')
const parent = await must('GET', `/orders/${lo.id}`, cust.token)
assert.equal(parent.laundry.stage, 'returning'); assert.ok(parent.laundry.returnOrderId); assert.equal(parent.returnOrder.leg, 'return')
const ret = parent.returnOrder
assert.equal(ret.parentId, lo.id); assert.equal(ret.status, 'ready'); assert.equal(ret.pickup.name, 'Sparkle'); assert.equal(ret.dropoff.lat, dropoff.lat)
await winS.wait('job:new', (j) => j.orderId === ret.id)
ok('marking laundry ready creates + pays + dispatches return leg')
await must('POST', `/rider/jobs/${ret.id}/accept`, winU.token)
await must('POST', `/rider/orders/${ret.id}/status`, winU.token, { status: 'picked_up' })
await must('POST', `/rider/orders/${ret.id}/status`, winU.token, { status: 'on_the_way' })
assert.equal((await api('POST', `/rider/orders/${ret.id}/status`, winU.token, { status: 'delivered', code: '12' })).status, 422)
const retDone = await must('POST', `/rider/orders/${ret.id}/status`, winU.token, { status: 'delivered', code: ret.handoverCode })
assert.equal(retDone.status, 'delivered'); ok('return leg delivered with its own handover code')

console.log('E: realtime + access control')
const ack = await new Promise((res) => custS.s.emit('order:join', { id: oid }, res)); assert.equal(ack.ok, true)
const stranger = sock(cust2.token); await until(() => stranger.s.connected)
const ack2 = await new Promise((res) => stranger.s.emit('order:join', { id: oid }, res)); assert.equal(ack2.error, 'forbidden')
assert.equal((await api('GET', `/orders/${oid}`, cust2.token)).status, 403)
const cl = await must('GET', `/orders/${oid}`, cust.token); assert.equal(cl.events.length, 8)
assert.equal((await api('GET', '/orders')).status, 401)
const rk = await new Promise((res) => winS.s.emit('rider:ping', { lat: -0.3, lng: 36.08 }, res)); assert.ok(rk.ok || rk.error, 'socket ping acked')
ok('order:join access control, order history, socket ping ack')

console.log(`\nALL PASSED (${passed} checks)`)
for (const x of [custS, r1S, r2S, shopSock, stranger]) x.s.close()
await db.end()
process.exit(0)
