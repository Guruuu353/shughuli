import { randomBytes } from 'node:crypto'
import { config } from '../config.js'
import { getSettings, setSetting } from '../settings.js'
import { encrypt, decrypt } from './secrets.js'
import { one, exec } from '../db.js'
import { AppError } from './errors.js'
import { settlePayment } from './orderFlow.js'

// Daraja (Safaricom M-Pesa Express / STK push + B2C). Settings come from the DB `mpesa` group first (secrets encrypted), env as fallback.
// mode: mock (default, auto-succeeds after ~3s) | sandbox | production.
const BASE = { sandbox: 'https://sandbox.safaricom.co.ke', production: 'https://api.safaricom.co.ke' }
const MOCK_DELAY_MS = Number(process.env.MPESA_MOCK_DELAY_MS || 3000)
const ENV_MODE = config.mpesa.mode
let tokenCache = { k: '', value: null, exp: 0 }

// Effective config: DB value if set, else env. Decrypts secrets.
export async function getMpesaConfig() {
  const s = (await getSettings()).mpesa || {}
  const e = config.mpesa
  const b = s.b2c || {}
  const c = {
    mode: s.mode || ENV_MODE, shortcode: s.shortcode || e.shortcode, transactionType: s.transactionType || e.transactionType,
    consumerKey: decrypt(s.consumerKey) || e.consumerKey, consumerSecret: decrypt(s.consumerSecret) || e.consumerSecret, passkey: decrypt(s.passkey) || e.passkey,
    callbackSecret: decrypt(s.callbackSecret) || e.callbackSecret,
    b2c: { shortcode: b.shortcode || '', initiatorName: b.initiatorName || '', securityCredential: decrypt(b.securityCredential), commandId: b.commandId || 'BusinessPayment' },
    source: { mode: s.mode ? 'db' : 'env', envMode: ENV_MODE, keys: s.consumerKey ? 'db' : e.consumerKey ? 'env' : 'none' },
  }
  c.b2cReady = !!(c.b2c.initiatorName && c.b2c.securityCredential && (c.b2c.shortcode || c.shortcode))
  config.mpesa.mode = c.mode // keep public /config (mpesaMode) in sync
  return c
}
// Make sure a random callback secret exists in the DB (generated once).
export async function ensureCallbackSecret() {
  const s = (await getSettings(true)).mpesa || {}
  if (s.callbackSecret) return decrypt(s.callbackSecret)
  const sec = randomBytes(18).toString('hex')
  await setSetting('mpesa', { ...s, callbackSecret: encrypt(sec) })
  return sec
}
export const callbackUrl = async () => `${config.publicUrl}/api/payments/mpesa/callback/${await ensureCallbackSecret()}`
export async function validCallbackSecret(sec) {
  const c = await getMpesaConfig()
  return sec === c.callbackSecret || sec === config.mpesa.callbackSecret
}

export async function darajaToken(c) {
  c = c || await getMpesaConfig()
  const k = `${c.mode}:${c.consumerKey}:${c.consumerSecret}`
  if (tokenCache.k === k && tokenCache.value && Date.now() < tokenCache.exp) return tokenCache.value
  const r = await fetch(`${BASE[c.mode]}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: 'Basic ' + Buffer.from(`${c.consumerKey}:${c.consumerSecret}`).toString('base64') },
  })
  if (!r.ok) throw new Error(`Daraja auth failed (${r.status})`)
  const j = await r.json()
  tokenCache = { k, value: j.access_token, exp: Date.now() + (Number(j.expires_in || 3599) - 60) * 1000 }
  return tokenCache.value
}
export async function testConnection() {
  const c = await getMpesaConfig()
  if (c.mode === 'mock') return { ok: true, mode: 'mock', message: 'Mock mode: no real Safaricom call is made. Payments auto-succeed after a few seconds.' }
  if (!c.consumerKey || !c.consumerSecret) return { ok: false, mode: c.mode, message: 'Consumer key and secret are not set.' }
  try { await darajaToken({ ...c }); tokenCache = { k: '', value: null, exp: 0 }; return { ok: true, mode: c.mode, message: 'Connected: Safaricom issued an access token.' } }
  catch (e) { return { ok: false, mode: c.mode, message: e.message } }
}

const stamp = () => new Date(Date.now() + 3 * 3600 * 1000).toISOString().replace(/[-:T]/g, '').slice(0, 14) // EAT yyyymmddHHmmss

async function darajaStk(c, { phone, amount, reference, description }) {
  const { shortcode, passkey, transactionType, mode } = c
  const ts = stamp()
  const body = {
    BusinessShortCode: shortcode, Password: Buffer.from(shortcode + passkey + ts).toString('base64'), Timestamp: ts,
    TransactionType: transactionType, Amount: amount, PartyA: phone, PartyB: shortcode, PhoneNumber: phone,
    CallBackURL: await callbackUrl(), AccountReference: String(reference).slice(0, 12), TransactionDesc: String(description || 'Shughuli').slice(0, 13),
  }
  const r = await fetch(`${BASE[mode]}/mpesa/stkpush/v1/processrequest`, {
    method: 'POST', headers: { Authorization: `Bearer ${await darajaToken(c)}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || String(j.ResponseCode) !== '0') throw new Error(j.errorMessage || j.ResponseDescription || `STK push failed (${r.status})`)
  return { checkoutId: j.CheckoutRequestID, merchantRequestId: j.MerchantRequestID }
}

// B2C payout to a phone. Mock mode succeeds at once. Real mode is asynchronous: the final result arrives on /payments/mpesa/b2c/result/:secret.
export async function b2cPay({ phone, amount, remarks, occasion }) {
  const c = await getMpesaConfig()
  if (!c.b2cReady) throw new AppError(409, 'b2c_not_configured', 'B2C is not configured')
  if (c.mode === 'mock') return { mock: true, ref: 'MKB' + randomBytes(4).toString('hex').toUpperCase(), conversationId: 'AG_MOCK_' + randomBytes(6).toString('hex') }
  const sec = await ensureCallbackSecret()
  const body = {
    InitiatorName: c.b2c.initiatorName, SecurityCredential: c.b2c.securityCredential, CommandID: c.b2c.commandId, Amount: Math.round(amount),
    PartyA: c.b2c.shortcode || c.shortcode, PartyB: phone, Remarks: String(remarks || 'Shughuli payout').slice(0, 100), Occasion: String(occasion || '').slice(0, 100),
    QueueTimeOutURL: `${config.publicUrl}/api/payments/mpesa/b2c/timeout/${sec}`, ResultURL: `${config.publicUrl}/api/payments/mpesa/b2c/result/${sec}`,
  }
  const r = await fetch(`${BASE[c.mode]}/mpesa/b2c/v1/paymentrequest`, { method: 'POST', headers: { Authorization: `Bearer ${await darajaToken(c)}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || String(j.ResponseCode) !== '0') throw new AppError(502, 'b2c_failed', j.errorMessage || j.ResponseDescription || `B2C request failed (${r.status})`)
  return { mock: false, conversationId: j.ConversationID, originatorId: j.OriginatorConversationID }
}

// Create a payment row and push the STK prompt. Resolves with the payment row (status 'pending').
export async function initiateStk({ userId, phone, amount, purpose, orderId = null, reference, description }) {
  amount = Math.round(amount)
  if (!(amount >= 1)) throw new AppError(422, 'validation', 'Invalid amount')
  const pay = await one(
    `insert into payments(order_id, user_id, purpose, method, amount, status, phone) values ($1,$2,$3,'mpesa',$4,'initiated',$5) returning *`,
    [orderId, userId, purpose, amount, phone]
  )
  try {
    let ids
    const c = await getMpesaConfig()
    if (c.mode === 'mock') {
      ids = { checkoutId: 'ws_CO_MOCK_' + randomBytes(8).toString('hex'), merchantRequestId: 'mock-' + randomBytes(4).toString('hex') }
    } else {
      ids = await darajaStk(c, { phone, amount, reference: reference || orderId || 'Shughuli', description })
    }
    const updated = await one(
      `update payments set status='pending', mpesa_checkout_id=$2, mpesa_merchant_request_id=$3, updated_at=now() where id=$1 returning *`,
      [pay.id, ids.checkoutId, ids.merchantRequestId]
    )
    if (c.mode === 'mock') scheduleMock(updated)
    return updated
  } catch (e) {
    await exec(`update payments set status='failed', result_desc=$2, updated_at=now() where id=$1`, [pay.id, String(e.message).slice(0, 200)])
    console.error('[mpesa] stk failed', e.message)
    throw new AppError(502, 'mpesa_unavailable', 'Could not start the M-Pesa prompt. Please try again.')
  }
}

// Build a Daraja-shaped callback and run it through the same path as the real webhook. A phone ending 0000 simulates "cancelled by user".
export function mockCallbackBody(p, ok = !String(p.phone || '').endsWith('0000')) {
  const stk = { MerchantRequestID: p.mpesaMerchantRequestId, CheckoutRequestID: p.mpesaCheckoutId }
  if (!ok) return { Body: { stkCallback: { ...stk, ResultCode: 1032, ResultDesc: 'Request cancelled by user' } } }
  return {
    Body: {
      stkCallback: {
        ...stk, ResultCode: 0, ResultDesc: 'The service request is processed successfully.',
        CallbackMetadata: { Item: [
          { Name: 'Amount', Value: p.amount }, { Name: 'MpesaReceiptNumber', Value: 'MK' + randomBytes(4).toString('hex').toUpperCase() },
          { Name: 'TransactionDate', Value: Number(stamp()) }, { Name: 'PhoneNumber', Value: Number(p.phone) },
        ] },
      },
    },
  }
}
export function scheduleMock(p, delay = MOCK_DELAY_MS) {
  setTimeout(() => { processCallback(mockCallbackBody(p)).catch((e) => console.error('[mpesa mock]', e)) }, delay)
}

// Entry point for both the real webhook and the mock. Idempotent: a payment completes only once.
export async function processCallback(body) {
  const cb = body?.Body?.stkCallback
  if (!cb?.CheckoutRequestID) return { handled: false }
  const pay = await one('select * from payments where mpesa_checkout_id = $1', [cb.CheckoutRequestID])
  if (!pay) return { handled: false }
  const meta = Object.fromEntries((cb.CallbackMetadata?.Item || []).map((i) => [i.Name, i.Value]))
  const ok = Number(cb.ResultCode) === 0
  const status = ok ? 'success' : Number(cb.ResultCode) === 1032 ? 'cancelled' : 'failed'
  const updated = await one(
    `update payments set status=$2, result_code=$3, result_desc=$4, mpesa_receipt=$5, raw=$6::jsonb, updated_at=now()
     where id=$1 and status in ('initiated','pending') returning *`,
    [pay.id, status, Number(cb.ResultCode), String(cb.ResultDesc || '').slice(0, 250), meta.MpesaReceiptNumber || null, JSON.stringify(body)]
  )
  if (!updated) return { handled: true, duplicate: true }
  await settlePayment(updated)
  return { handled: true, status }
}
