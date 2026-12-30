// Feed ranking/search, reactions, pictures in chat and comments, profile cards, Shughuli Points, uploads that survive a redeploy.
import assert from 'node:assert/strict'
import { readdirSync, unlinkSync } from 'node:fs'
const BASE = process.env.BASE || 'http://localhost:4012'
const api = async (m, p, t, b) => { const r = await fetch(BASE + '/api' + p, { method: m, headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, body: await r.json().catch(() => null) } }
const ok = (m) => console.log('  ok', m)
const login = async (phone, password = 'Pass#1234') => { const r = await api('POST', '/auth/login', null, { phone, password }); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.token }
const cust = await login('0711000001'), shop = await login('0733000001'), admin = await login('0700000001', 'Admin#12345')

let r = await api('POST', '/posts', shop, { type: 'update', text: 'Fresh zebra blankets washed today' }); assert.equal(r.status, 201); const post = r.body
for (const q of ['', '?sort=foryou', '?sort=trending', '?sort=foryou&offset=1']) assert.equal((await api('GET', '/feed' + q, cust)).status, 200, q)
assert.equal((await api('GET', '/feed?sort=foryou')).status, 200); ok('feed: newest, for you, trending, signed out')
r = await api('GET', '/feed?q=zebra'); assert.deepEqual(r.body.items.map((p) => p.id), [post.id]); assert.ok(Array.isArray(r.body.items[0].items)); ok('feed search')
assert.equal((await api('GET', `/feed?niche=${post.niche}`)).body.items.some((p) => p.id === post.id), true); assert.equal((await api('GET', '/feed/topics')).status, 200); ok('feed niche and topics')

await api('POST', `/posts/${post.id}/like`, cust); await api('POST', `/posts/${post.id}/tap`, cust, { n: 3 }); await api('POST', `/posts/${post.id}/tap`, cust, { n: 2 })
r = await api('GET', `/posts/${post.id}/reactions`, shop); assert.equal(r.body.likes.length, 1); assert.equal(r.body.cheers[0].n, 5)
assert.equal((await api('GET', `/posts/${post.id}/reactions`)).status, 401)
const me = r.body.likes[0].id
r = await api('GET', '/people/' + me, shop); assert.equal(r.status, 200); assert.equal(r.body.phone, undefined); assert.equal((await api('GET', '/people/' + me)).status, 401); ok('who liked and cheered, profile card')

r = await api('POST', `/posts/${post.id}/comments`, cust, { mediaUrl: '/gifs/sawa.gif' }); assert.equal(r.status, 201)
assert.equal((await api('POST', `/posts/${post.id}/comments`, cust, { mediaUrl: 'https://evil.example/x.gif' })).status, 400)
assert.equal((await api('GET', `/posts/${post.id}/comments`)).body.items[0].mediaUrl, '/gifs/sawa.gif'); ok('GIF comment; outside links refused')

await api('POST', '/live/' + ((await api('GET', '/live')).body.items[0]?.id || '00000000-0000-0000-0000-000000000000') + '/end', shop)
r = await api('POST', '/live/start', shop, { title: 'Test live' }); assert.equal(r.status, 201, JSON.stringify(r.body)); const live = r.body.id
r = await api('POST', `/live/${live}/message`, cust, { mediaUrl: '/gifs/moto.gif' }); assert.equal(r.status, 201); const mid = r.body.id
assert.equal((await api('POST', `/live/${live}/message`, cust, {})).status, 400)
assert.equal((await api('DELETE', `/live/${live}/messages/${mid}`, cust)).status, 403)
assert.equal((await api('DELETE', `/live/${live}/messages/${mid}`, shop)).status, 200)
assert.equal((await api('GET', `/live/${live}`)).body.messages.length, 0); await api('POST', `/live/${live}/end`, shop); ok('live chat GIF, host removes it')

r = await api('GET', '/admin/points', admin); assert.equal(r.status, 200)
const c = r.body.candidates[0]; assert.ok(c, 'a shop to add')
r = await api('POST', '/admin/points', admin, { providerId: c.id }); assert.equal(r.status, 201, JSON.stringify(r.body))
assert.ok((await api('GET', '/stations')).body.some((s) => s.name === c.name))
assert.equal((await api('PATCH', '/admin/points/' + r.body.id, admin, { active: false })).status, 200)
assert.equal((await api('GET', '/admin/points', cust)).status, 403); ok('admin adds and hides a Shughuli Point')

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
const fd = new FormData(); fd.append('file', new Blob([png], { type: 'image/png' }), 'a.png')
r = await (await fetch(BASE + '/api/upload?kind=image', { method: 'POST', headers: { authorization: 'Bearer ' + cust }, body: fd })).json()
const name = r.url.split('/').pop(); const dir = new URL('../uploads/', import.meta.url)
assert.ok(readdirSync(dir).includes(name)); unlinkSync(new URL(name, dir))
const back = await fetch(`${BASE}/uploads/${name}`); assert.equal(back.status, 200); assert.equal((await back.arrayBuffer()).byteLength, png.length); ok('picture still served after the disk copy is gone')
assert.equal((await api('POST', `/posts/${post.id}/comments`, cust, { mediaUrl: r.url })).status, 201)
console.log('ALL PASSED')
