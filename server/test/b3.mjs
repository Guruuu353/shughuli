// Run: DATABASE_URL=... PORT=4013 node test/b3.mjs
import assert from 'node:assert/strict'
import { io as ioc } from 'socket.io-client'
import { createServer } from '../src/index.js'
import { pool, q, one, exec } from '../src/db.js'
import { signToken } from '../src/lib/auth.js'

const { server } = await createServer()
await new Promise((r) => server.listen(Number(process.env.PORT || 4013), r))
const base = `http://localhost:${process.env.PORT || 4013}/api`
let pass = 0
const ok = (c, m) => { assert.ok(c, m); pass++ }
const call = async (method, path, token, body) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const text = await res.text()
  let json; try { json = JSON.parse(text) } catch { json = text }
  return { status: res.status, json, res }
}
const eq = (r, s, m) => assert.equal(r.status, s, `${m}: got ${r.status} ${JSON.stringify(r.json).slice(0, 300)}`) || pass++
const mkUser = async (name, phone, roles = ['customer'], extra = {}) => {
  const u = await one(`insert into users(name, phone, password_hash, roles, location_consent, last_lat, last_lng, last_location_at) values ($1,$2,'x',$3,$4,$5,$6,$7) returning *`,
    [name, phone, roles, !!extra.loc, extra.loc ? -0.3 : null, extra.loc ? 36.07 : null, extra.loc ? new Date() : null])
  return { u, t: signToken(u) }
}
await exec('truncate users cascade')
const admin = await mkUser('Adm', '254700000001', ['customer', 'admin'], { loc: true })
const cust = await mkUser('Cust', '254700000002', ['customer'], { loc: true })
const cust2 = await mkUser('Cust2', '254700000003')
const prov = await mkUser('Shop', '254700000004', ['customer'])
const rider = await mkUser('Rider', '254700000005', ['customer'])
const applicant = await mkUser('Applicant', '254700000006', ['customer'])
const cat = (await one('select id from categories limit 1')).id
const P = await one(`insert into providers(user_id,type,business_name,status,lat,lng,categories,verified) values ($1,'shop','Mama Shop','approved',-0.3,36.07,$2,true) returning *`, [prov.u.id, [cat]])
const R = await one(`insert into providers(user_id,type,business_name,status,online,last_lat,last_lng,last_ping_at) values ($1,'rider','Fast Rider','approved',true,-0.31,36.08,now()) returning *`, [rider.u.id])
const A = await one(`insert into providers(user_id,type,business_name,status,submitted_at) values ($1,'rider','New Rider','pending',now()) returning *`, [applicant.u.id])
await exec(`insert into rider_pings(provider_id,lat,lng) values ($1,-0.31,36.08)`, [R.id])
const O = (id, status, extra = '') => exec(`insert into orders(id,customer_id,category_id,provider_id,rider_id,mode,status,pickup,dropoff,quote,total,pay_method,pay_status,handover_code,platform_fee,rider_earning,provider_earning) values ($1,$2,$3,$4,$5,'boda',$6,'{"lat":-0.3,"lng":36.07}','{"lat":-0.31,"lng":36.08}','{}',500,'mpesa','paid','1234',50,100,350)`, [id, cust.u.id, cat, P.id, R.id, status])
await O('SHT001', 'enroute'); await O('SHT002', 'delivered'); await O('SHT003', 'placed')
await exec(`insert into payouts(user_id,provider_id,amount,method) values ($1,$2,1000,'{}')`, [prov.u.id, P.id])
const tk = await one(`insert into tickets(user_id, subject) values ($1,'Help me') returning id`, [cust.u.id])
await exec(`insert into ticket_messages(ticket_id,author_id,body) values ($1,$2,'hello')`, [tk.id, cust.u.id])

// --- 403 / 401
eq(await call('GET', '/admin/stats'), 401, 'anon')
for (const p of ['/admin/stats', '/admin/live-map', '/admin/users', '/admin/providers', '/admin/orders', '/admin/payments', '/admin/ledger', '/admin/payouts', '/admin/reports/sales', '/admin/banners', '/admin/posts', '/admin/post-reports', '/admin/tickets', '/admin/settings', '/admin/pages', '/admin/audit'])
  eq(await call('GET', p, cust.t), 403, 'non-admin ' + p)
// --- admin reads
for (const p of ['/admin/stats', '/admin/live-map', '/admin/users', '/admin/users?q=Cust', '/admin/providers?status=pending', '/admin/orders', '/admin/orders/SHT001', '/admin/payments', '/admin/ledger', '/admin/payouts', '/admin/banners', '/admin/posts', '/admin/post-reports', '/admin/tickets', '/admin/settings', '/admin/pages', '/admin/audit', `/admin/users/${cust.u.id}`, `/admin/providers/${A.id}`, `/admin/tickets/${tk.id}`])
  { const r = await call('GET', p, admin.t); eq(r, 200, p); if (p === '/admin/stats') console.log('stats', JSON.stringify(r.json).slice(0, 400)); if (p === '/admin/live-map') { console.log('map', JSON.stringify(r.json).slice(0, 500)); ok(r.json.riders?.length >= 1 && r.json.users?.length >= 1 && r.json.orders?.length >= 1, 'live-map contents') } }
for (const k of ['sales', 'providers', 'riders', 'categories']) {
  const j = await call('GET', `/admin/reports/${k}`, admin.t); eq(j, 200, 'report ' + k)
  const c = await call('GET', `/admin/reports/${k}?format=csv`, admin.t); eq(c, 200, 'csv ' + k); ok(c.res.headers.get('content-type').startsWith('text/csv'), 'csv ctype')
}
eq(await call('GET', '/admin/orders?format=csv', admin.t), 200, 'orders csv')
eq(await call('GET', '/admin/audit?format=csv', admin.t), 200, 'audit csv')
// --- users
let r = await call('PATCH', `/admin/users/${cust2.u.id}`, admin.t, { status: 'suspended' }); eq(r, 200, 'block')
ok((await one('select status from users where id=$1', [cust2.u.id])).status === 'suspended', 'blocked')
r = await call('PATCH', `/admin/users/${cust2.u.id}`, admin.t, { status: 'active', walletAdjust: { amount: 500, note: 'goodwill' } }); eq(r, 200, 'wallet adjust ' + JSON.stringify(r.json))
ok((await one('select wallet_balance w from users where id=$1', [cust2.u.id])).w === 500, 'wallet 500')
ok((await one(`select count(*)::int n from ledger where user_id=$1 and kind='adjustment'`, [cust2.u.id])).n === 1, 'ledger row')
// --- providers
r = await call('POST', `/admin/providers/${A.id}/approve`, admin.t, {}); eq(r, 200, 'approve ' + JSON.stringify(r.json))
ok((await one('select roles from users where id=$1', [applicant.u.id])).roles.includes('rider'), 'rider role added')
ok((await one('select count(*)::int n from notifications where user_id=$1', [applicant.u.id])).n >= 1, 'notified')
r = await call('POST', `/admin/providers/${A.id}/suspend`, admin.t, { reason: 'test' }); eq(r, 200, 'suspend')
eq(await call('POST', `/admin/providers/${A.id}/reject`, admin.t, { reason: 'not allowed now' }), 409, 'reject suspended -> 409')
const B = await one(`insert into providers(user_id,type,business_name,status) values ($1,'shop','Rej','pending') returning id`, [cust2.u.id])
r = await call('POST', `/admin/providers/${B.id}/reject`, admin.t, { reason: 'bad docs' }); eq(r, 200, 'reject')
// --- orders
r = await call('PATCH', '/admin/orders/SHT003', admin.t, { status: 'cancelled', reason: 'test' }); eq(r, 200, 'cancel'); ok((await one(`select pay_status p from orders where id='SHT003'`)).p === 'refunded', 'refunded')
r = await call('PATCH', '/admin/orders/SHT001', admin.t, { riderId: null }); eq(r, 200, 'unassign'); eq(await call('PATCH', '/admin/orders/SHT001', admin.t, { riderId: R.id }), 200, 'reassign')
// --- payouts
const po = await one('select id from payouts limit 1')
r = await call('POST', `/admin/payouts/${po.id}/pay`, admin.t, { mpesaRef: 'ABC123' }); eq(r, 200, 'pay payout ' + JSON.stringify(r.json))
ok((await one('select status from payouts where id=$1', [po.id])).status === 'paid', 'paid')
// --- banners
r = await call('POST', '/admin/banners', admin.t, { title: 'Sale', placement: 'home_hero', status: 'active' }); eq(r, 201, 'banner create ' + JSON.stringify(r.json))
const bid = r.json.id
r = await call('GET', '/banners?placement=home'); eq(r, 200, 'public banners'); ok(r.json.items.length === 1, 'banner visible')
eq(await call('POST', `/banners/${bid}/impression`), 200, 'impr'); eq(await call('POST', `/banners/${bid}/click`), 200, 'click')
ok((await one('select impressions i, clicks c from banner_stats where banner_id=$1', [bid])).c === 1, 'stats')
eq(await call('PATCH', `/admin/banners/${bid}`, admin.t, { status: 'paused' }), 200, 'banner patch')
ok((await call('GET', '/banners?placement=home')).json.items.length === 0, 'paused hidden')
eq(await call('DELETE', `/admin/banners/${bid}`, admin.t), 200, 'banner delete')
// --- feed
r = await call('POST', '/posts', cust.t, { type: 'tip', text: 'hi' }); eq(r, 403, 'non provider post')
r = await call('POST', '/posts', prov.t, { type: 'offer', text: 'Half price', offerPrice: 100 }); eq(r, 201, 'post ' + JSON.stringify(r.json))
const pid = r.json.id
eq(await call('POST', '/posts', prov.t, { type: 'video', text: 'x' }), 422, 'video needs media')
r = await call('GET', '/feed'); eq(r, 200, 'feed'); ok(r.json.items.length === 1 && r.json.items[0].provider.name === 'Mama Shop', 'feed item')
r = await call('POST', `/posts/${pid}/like`, cust.t); ok(r.json.liked === true && r.json.likesCount === 1, 'like')
r = await call('POST', `/posts/${pid}/like`, cust.t); ok(r.json.liked === false && r.json.likesCount === 0, 'unlike')
await call('POST', `/posts/${pid}/like`, cust.t)
r = await call('POST', `/posts/${pid}/comments`, cust.t, { text: 'nice' }); eq(r, 201, 'comment'); const cid = r.json.id
r = await call('GET', `/posts/${pid}/comments`); ok(r.json.items.length === 1, 'comments list')
r = await call('GET', '/feed', cust.t); ok(r.json.items[0].liked === true, 'liked flag')
r = await call('POST', `/posts/${pid}/report`, cust.t, { reason: 'spam post' }); eq(r, 201, 'report')
eq(await call('POST', `/posts/${pid}/report`, cust.t, { reason: 'spam post' }), 201, 'dup report ok')
r = await call('POST', `/follow/${P.id}`, cust.t); ok(r.json.following === true && r.json.followers === 1, 'follow')
// moderation
r = await call('GET', '/admin/post-reports?status=open', admin.t); eq(r, 200, 'reports queue'); ok(r.json.items.length === 1, 'one report'); console.log('report', JSON.stringify(r.json.items[0]).slice(0, 300))
const rep = r.json.items[0]
r = await call('POST', `/admin/post-reports/${rep.id}`, admin.t, { action: 'hide', resolution: 'spam' }); console.log('resolve', r.status, JSON.stringify(r.json).slice(0, 200))
r = await call('PATCH', `/admin/posts/${pid}`, admin.t, { status: 'hidden' }); eq(r, 200, 'hide post')
ok((await call('GET', '/feed')).json.items.length === 0, 'hidden not in feed')
eq(await call('DELETE', `/admin/post-comments/${cid}`, admin.t), 200, 'del comment')
// --- tickets
eq(await call('POST', `/admin/tickets/${tk.id}/reply`, admin.t, { body: 'On it' }), 201, 'ticket reply')
eq(await call('POST', `/admin/tickets/${tk.id}/close`, admin.t, {}), 200, 'ticket close')
// --- settings
r = await call('PUT', '/admin/settings', admin.t, { pricing: { serviceFeePct: 7 } }); eq(r, 200, 'settings put ' + JSON.stringify(r.json).slice(0, 200))
ok((await call('GET', '/admin/settings', admin.t)).json.pricing.serviceFeePct === 7, 'setting saved')
eq(await call('PUT', '/admin/settings', admin.t, { pricing: { serviceFeePct: 'abc' } }), 422, 'settings validation')
eq(await call('PUT', '/admin/settings', admin.t, { bogus: {} }), 400, 'unknown group')
// --- pages
await exec(`insert into pages(slug,title,body_md) values ('terms-test','Terms','v1') on conflict do nothing`)
const pg = (await q(`select slug, version from pages where slug='terms-test'`))[0]
r = await call('PUT', `/admin/pages/${pg.slug}`, admin.t, { title: 'T', bodyMd: 'new body' }); eq(r, 200, 'page put ' + JSON.stringify(r.json).slice(0, 200))
ok((await one('select version from pages where slug=$1', [pg.slug])).version === pg.version + 1, 'version bumped')
ok((await one('select count(*)::int n from page_versions where slug=$1', [pg.slug])).n >= 1, 'version stored')
r = await call('POST', '/admin/pages', admin.t, { slug: 'new-page', title: 'New', bodyMd: 'x', kind: 'info' }); eq(r, 201, 'page create')
eq(await call('DELETE', '/admin/pages/new-page', admin.t), 200, 'page delete')
// --- audit
r = await call('GET', '/admin/audit?action=provider.approve', admin.t); ok(r.json.items.length >= 1, 'audit filter')
ok(((await call('GET', '/admin/audit?format=csv', admin.t)).json + '').includes('provider.'), 'audit csv has rows')

// --- live
r = await call('POST', '/live/start', cust.t, { title: 'x' }); eq(r, 403, 'non-provider live')
r = await call('POST', '/live/start', prov.t, { title: 'Flash sale' }); eq(r, 201, 'live start ' + JSON.stringify(r.json)); const lid = r.json.id
eq(await call('POST', '/live/start', prov.t, { title: 'again' }), 409, 'double live')
r = await call('GET', '/live'); ok(r.json.items.length === 1, 'active live')
const sock = (t) => new Promise((res, rej) => { const s = ioc(`http://localhost:${process.env.PORT || 4013}`, { auth: t ? { token: t } : {}, transports: ['websocket'] }); s.on('connect', () => res(s)); s.on('connect_error', rej) })
const emitAck = (s, ev, p) => new Promise((res) => s.emit(ev, p, res))
const next = (s, ev) => new Promise((res) => s.once(ev, res))
const host = await sock(prov.t), v1 = await sock(cust.t), v2 = await sock()
ok((await emitAck(host, 'live:join', { id: lid })).host === true, 'host join')
const vj = next(host, 'live:viewer-joined')
const j1 = await emitAck(v1, 'live:join', { id: lid }); ok(j1.ok && !j1.host && j1.viewers === 1, 'viewer join count ' + JSON.stringify(j1))
const viewerId = (await vj).viewerId; ok(viewerId === v1.id, 'host told of viewer')
await emitAck(v2, 'live:join', { id: lid })
// chat
let m = next(host, 'live:message'); ok((await emitAck(v1, 'live:chat', { id: lid, text: 'hello live' })).ok, 'chat ack'); ok((await m).text === 'hello live', 'host got chat')
ok((await emitAck(v2, 'live:chat', { id: lid, text: 'anon' })).error === 'auth', 'anon cannot chat')
m = next(v2, 'live:message'); r = await call('POST', `/live/${lid}/message`, cust.t, { text: 'via rest' }); eq(r, 201, 'rest msg'); ok((await m).text === 'via rest', 'ws got rest msg')
// signaling
let o = next(v1, 'live:offer'); host.emit('live:offer', { id: lid, to: v1.id, sdp: { type: 'offer', sdp: 'X' } }); const off = await o; ok(off.from === host.id && off.sdp.sdp === 'X', 'offer relay')
let a = next(host, 'live:answer'); v1.emit('live:answer', { id: lid, sdp: { type: 'answer', sdp: 'Y' } }); ok((await a).from === v1.id, 'answer relay')
let ice = next(host, 'live:ice'); v1.emit('live:ice', { id: lid, candidate: { c: 1 } }); ok((await ice).candidate.c === 1, 'ice relay')
// viewer cannot target other viewer
let leaked = false; v2.once('live:offer', () => (leaked = true)); v1.emit('live:offer', { id: lid, to: v2.id, sdp: {} }); await new Promise((r) => setTimeout(r, 200)); ok(!leaked, 'no viewer->viewer')
// viewer count on leave
const cnt = next(host, 'live:viewers'); v2.disconnect(); ok((await cnt).count === 1, 'count after disconnect')
const ended = next(v1, 'live:ended'); eq(await call('POST', `/live/${lid}/end`, cust.t), 403, 'other cannot end'); eq(await call('POST', `/live/${lid}/end`, prov.t), 200, 'end'); await ended; ok(true, 'ended event')
eq(await call('POST', `/live/${lid}/message`, cust.t, { text: 'late' }), 400, 'msg after end')
ok((await call('GET', '/live')).json.items.length === 0, 'no active live')
console.log('peak', (await one('select peak_viewers p from live_sessions where id=$1', [lid])).p)
for (const s of [host, v1]) s.disconnect()
console.log(`OK ${pass} checks`)
server.close(); await pool.end(); process.exit(0)
