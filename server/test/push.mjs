// Web push: subscription rules and that stored keys are stable. Needs a running server on BASE and DATABASE_URL.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
const BASE = process.env.BASE || 'http://localhost:4012'
const api = async (m, p, t, b) => { const r = await fetch(BASE + '/api' + p, { method: m, headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, body: await r.json().catch(() => null) } }
const phone = '07' + String(10000000 + Math.floor(Math.random() * 80000000))
const reg = { name: 'Push Tester', phone, consents: ['terms-of-service', 'privacy-policy'] }
let r = await api('POST', '/auth/register', null, { ...reg, password: 'onlyletters' }); assert.equal(r.status, 422); console.log('  ok weak password refused')
r = await api('POST', '/auth/register', null, { ...reg, password: 'Pass#1234', marketing: { optIn: false, channels: [] } }); assert.equal(r.status, 201, JSON.stringify(r.body)); console.log('  ok register with the old channel list shape')
const t = r.body.token
r = await api('PATCH', '/me/consent', t, { marketing: { optIn: true, channels: { sms: true, push: true } } }); assert.equal(r.body.marketingOptIn, true)
r = await api('PATCH', '/me/consent', t, { marketing: { optIn: false, channels: { sms: false, push: false } } }); assert.equal(r.body.marketingOptIn, false); console.log('  ok offers toggle on and off')
const k1 = (await api('GET', '/push/key')).body.key; assert.equal((await api('GET', '/push/key')).body.key, k1); assert.ok(k1.length > 60); console.log('  ok push key')
const ec = crypto.createECDH('prime256v1'); ec.generateKeys()
const keys = { p256dh: ec.getPublicKey('base64url'), auth: crypto.randomBytes(16).toString('base64url') }
r = await api('POST', '/push/subscribe', t, { endpoint: 'https://169.254.169.254/x', keys }); assert.equal(r.status, 400); console.log('  ok unknown push host refused')
const endpoint = 'https://fcm.googleapis.com/fcm/send/test-' + phone
assert.equal((await api('POST', '/push/subscribe', t, { endpoint, keys })).status, 201)
assert.equal((await api('POST', '/push/test', t)).status, 200)
assert.equal((await api('POST', '/push/unsubscribe', t, { endpoint })).status, 200); console.log('  ok subscribe, test, unsubscribe')
console.log('ALL PASSED')
