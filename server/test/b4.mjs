// Scheduling, pickup radius, multi-stop errands, proximity alerts, cash, social test. Needs a running server (BASE, default http://localhost:4012) on a freshly seeded DB
// (DATABASE_URL), started with MPESA_MODE=mock MPESA_MOCK_DELAY_MS=400.  Run: node test/b4.mjs
import assert from 'node:assert/strict'
import pg from 'pg'
import { io } from 'socket.io-client'
import { signToken } from '../src/lib/auth.js'

const BASE = process.env.BASE || 'http://localhost:4012'
const DB = process.env.DATABASE_URL || 'postgresql://postgres:pw@localhost:54329/shughuli_b4'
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

let phoneN = 710100000 + Math.floor(Math.random() * 800000) * 10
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
const cust = await mkUser('Cust'), adminU = await mkUser('Admin', ['customer', 'admin']), riderU = await mkUser('Rider', ['customer', 'rider']), shopU = await mkUser('Owner', ['customer', 'provider'])
const shopId = await mkProvider(shopU, 'shop', 'Naka Butchery', { categories: ['butchery'], lat: -0.3031, lng: 36.08 })
const riderId = await mkProvider(riderU, 'rider', 'Rider', { vehicle: { modes: ['boda'] } })
const custS = sock(cust.token), riderS = sock(riderU.token)
await Promise.all([custS, riderS].map((x) => until(() => x.s.connected, 4000, 'connect')))
const goto = async (lat, lng) => { await sleep(750); await must('POST', '/rider/ping', riderU.token, { lat, lng }) }
await must('POST', '/rider/online', riderU.token, { online: true, locationConsent: true, lat: -0.303, lng: 36.12 })
await goto(-0.303, 36.12) // about 4.4 km east of the shop

const home = { name: 'Home', lat: -0.296, lng: 36.07 }
const base = { catId: 'butchery', providerId: shopId, dropoff: home, mode: 'boda', payMethod: 'cash', extras: [{ name: 'Beef 1kg', qty: 1, price: 650 }] }
const day = (n) => new Date(Date.now() + 3 * 3600_000 + n * 86400_000).toISOString().slice(0, 10)

console.log('delivery windows')
let r = await api('POST', '/orders', cust.token, { ...base, when: { day: 'date', date: day(-1), from: '10:00', to: '11:00' } })
assert.equal(r.status, 422); assert.ok(r.body.error.fields.when); ok('past time refused')
r = await api('POST', '/orders', cust.token, { ...base, when: { day: 'tomorrow', from: '14:00', to: '14:10' } }); assert.equal(r.status, 422); ok('window too short refused')
r = await api('POST', '/orders', cust.token, { ...base, when: { day: 'date', date: day(40), from: '10:00', to: '11:00' } }); assert.equal(r.status, 422); ok('too far ahead refused')
const later = await must('POST', '/orders', cust.token, { ...base, when: { day: 'tomorrow', from: '14:00', to: '15:00' } }, 201)
assert.equal(later.when.slot, '14:00–15:00'); assert.equal(later.urgency, 'scheduled'); assert.equal(new Date(later.when.from).getUTCHours(), 11); ok('tomorrow 2-3pm stored as Nakuru time')

console.log('pickup radius')
await must('POST', `/provider/orders/${later.id}/accept`, shopU.token); await must('POST', `/orders/${later.id}/ready`, shopU.token)
await sleep(300); assert.ok(!riderS.has('job:new', (j) => j.orderId === later.id)); ok('booked order does not ring riders early')
const now = await must('POST', '/orders', cust.token, base, 201)
await must('POST', `/provider/orders/${now.id}/accept`, shopU.token); await must('POST', `/orders/${now.id}/ready`, shopU.token)
let jobs = await must('GET', '/rider/jobs', riderU.token)
let j = jobs.find((x) => x.orderId === now.id); assert.ok(j?.locked && j.moveKm > 3); ok('far rider sees the job locked')
r = await api('POST', `/rider/jobs/${now.id}/accept`, riderU.token); assert.equal(r.status, 409); assert.match(r.body.error.message, /within 1 km/); ok('far rider cannot take it')
await sql(`update orders set ready_at = now() - interval '6 minutes' where id = $1`, [now.id])
await goto(-0.303, 36.115); jobs = await must('GET', '/rider/jobs', riderU.token)
assert.equal(jobs.find((x) => x.orderId === now.id).radiusKm, 5); ok('radius widens when nobody takes it')
await sql(`update orders set ready_at = now() where id = $1`, [now.id])
await goto(-0.3032, 36.0805)
await must('POST', `/rider/jobs/${now.id}/accept`, riderU.token); ok('near rider takes it')

console.log('proximity alerts')
await must('PATCH', `/orders/${now.id}/alerts`, cust.token, { radiusM: 2000 })
await must('POST', `/rider/orders/${now.id}/status`, riderU.token, { status: 'picked_up', goodsReceived: true })
await goto(-0.2965, 36.0712)
await custS.wait('rider:near', (d) => d.orderId === now.id); ok('customer told the rider is near')

console.log('multi-stop errand')
const stops = [
  { kind: 'collect', name: 'Parcel at Nakuru CBD', lat: -0.3031, lng: 36.0806 },
  { kind: 'buy', name: 'Groceries', lat: -0.3040, lng: 36.0790, budget: 800 },
  { kind: 'task', name: 'Pass by Naka', lat: -0.2740, lng: 36.0640 },
  { kind: 'deliver', name: 'Office', lat: -0.296, lng: 36.07 },
]
r = await api('POST', '/orders', cust.token, { catId: 'multi', dropoff: home, mode: 'boda', payMethod: 'cash' }); assert.equal(r.status, 422); ok('multi needs stops')
const m = await must('POST', '/orders', cust.token, { catId: 'multi', stops, dropoff: home, mode: 'boda', payMethod: 'cash' }, 201)
assert.equal(m.stops.length, 4); assert.equal(m.status, 'ready'); ok('multi-stop order goes straight to riders')
await goto(-0.3031, 36.0807)
await must('POST', `/rider/jobs/${m.id}/accept`, riderU.token)
r = await api('POST', `/rider/orders/${m.id}/stops/1`, riderU.token, { spent: 700 }); assert.equal(r.status, 409); ok('stops done in order')
await must('POST', `/rider/orders/${m.id}/stops/0`, riderU.token, {})
r = await api('POST', `/rider/orders/${m.id}/stops/1`, riderU.token, {}); assert.equal(r.status, 422); ok('buying stop needs the amount paid')
r = await api('POST', `/rider/orders/${m.id}/stops/1`, riderU.token, { spent: 5000 }); assert.equal(r.status, 422); ok('over budget refused')
await must('POST', `/rider/orders/${m.id}/stops/1`, riderU.token, { spent: 700 })
const last = await must('POST', `/rider/orders/${m.id}/stops/2`, riderU.token, {})
assert.equal(last.status, 'on_the_way'); ok('on the way after the last middle stop')
const code = (await sql('select handover_code from orders where id=$1', [m.id]))[0].handover_code
const done = await must('POST', `/rider/orders/${m.id}/status`, riderU.token, { status: 'delivered', code })
assert.equal(done.status, 'delivered'); ok('delivered with the handover code')

console.log('cash and admin')
const cash = await must('GET', '/admin/rider-cash?status=owing', adminU.token)
assert.ok(cash.items.length >= 1 && cash.owing > 0); ok('admin sees cash owed')
await must('POST', `/admin/rider-cash/${cash.items[0].id}/settle`, adminU.token, { note: 'received' })
r = await api('POST', `/admin/rider-cash/${cash.items[0].id}/settle`, adminU.token, {}); assert.equal(r.status, 409); ok('cash settled once')
await must('POST', '/admin/scheduler/run', adminU.token)
const lead = await must('POST', '/admin/leads', adminU.token, { name: 'Test Garage', type: 'mechanic' }, 201)
await must('PATCH', `/admin/leads/${lead.id}`, adminU.token, { status: 'contacted' }); ok('scheduler runs; partner leads saved')

console.log('social')
const post = await must('POST', '/posts', shopU.token, { type: 'update', text: 'Fresh goat today' }, 201)
const c1 = await must('POST', `/posts/${post.id}/comments`, cust.token, { text: 'How much?' }, 201)
const c2 = await must('POST', `/posts/${post.id}/comments`, shopU.token, { text: '800 per kg', parentId: c1.id }, 201)
assert.equal(c2.parentId, c1.id)
const l = await must('POST', `/comments/${c1.id}/like`, shopU.token); assert.deepEqual([l.liked, l.likesCount], [true, 1])
const list = await must('GET', `/posts/${post.id}/comments`, shopU.token); assert.equal(list.items.length, 2); assert.ok(list.items[0].liked)
assert.equal((await must('POST', `/posts/${post.id}/tap`, cust.token, { n: 5 })).tapsCount, 5); ok('replies, comment likes and taps')

for (const x of [custS, riderS]) x.s.close()
await db.end()
console.log(`ALL PASSED (${passed} checks)`)
