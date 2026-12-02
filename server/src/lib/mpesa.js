import { randomBytes } from 'node:crypto'
import { config } from '../config.js'
import { one, exec } from '../db.js'
import { AppError } from './errors.js'
import { settlePayment } from './orderFlow.js'

// Daraja (Safaricom M-Pesa Express / STK push). MPESA_MODE: mock (default, auto-succeeds after ~3s) | sandbox | production.
const BASE = { sandbox: 'https://sandbox.safaricom.co.ke', production: 'https://api.safaricom.co.ke' }
const MOCK_DELAY_MS = Number(process.env.MPESA_MOCK_DELAY_MS || 3000)
let tokenCache = { value: null, exp: 0 }

async function darajaToken() {
  if (tokenCache.value && Date.now() < tokenCache.exp) return tokenCache.value
  const { consumerKey, consumerSecret, mode } = config.mpesa
  const r = await fetch(`${BASE[mode]}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: 'Basic ' + Buffer.from(`${consumerKey}:${consumerSecret}`).toString('base64') },
  })
  if (!r.ok) throw new Error(`Daraja auth failed (${r.status})`)
  const j = await r.json()
  tokenCache = { value: j.access_token, exp: Date.now() + (Number(j.expires_in || 3599) - 60) * 1000 }
  return tokenCache.value
}

const stamp = () => new Date(Date.now() + 3 * 3600 * 1000).toISOString().replace(/[-:T]/g, '').slice(0, 14) // EAT yyyymmddHHmmss

export const callbackUrl = () => `${config.publicUrl}/api/payments/mpesa/callback/${config.mpesa.callbackSecret}`

async function darajaStk({ phone, amount, reference, description }) {
  const { shortcode, passkey, transactionType, mode } = config.mpesa
  const ts = stamp()
  const body = {
    BusinessShortCode: shortcode, Password: Buffer.from(shortcode + passkey + ts).toString('base64'), Timestamp: ts,
    TransactionType: transactionType, Amount: amount, PartyA: phone, PartyB: shortcode, PhoneNumber: phone,
    CallBackURL: callbackUrl(), AccountReference: String(reference).slice(0, 12), TransactionDesc: String(description || 'Shughuli').slice(0, 13),
  }
  const r = await fetch(`${BASE[mode]}/mpesa/stkpush/v1/processrequest`, {
    method: 'POST', headers: { Authorization: `Bearer ${await darajaToken()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || String(j.ResponseCode) !== '0') throw new Error(j.errorMessage || j.ResponseDescription || `STK push failed (${r.status})`)
  return { checkoutId: j.CheckoutRequestID, merchantRequestId: j.MerchantRequestID }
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
    if (config.mpesa.mode === 'mock') {
      ids = { checkoutId: 'ws_CO_MOCK_' + randomBytes(8).toString('hex'), merchantRequestId: 'mock-' + randomBytes(4).toString('hex') }
    } else {
      ids = await darajaStk({ phone, amount, reference: reference || orderId || 'Shughuli', description })
    }
    const updated = await one(
      `update payments set status='pending', mpesa_checkout_id=$2, mpesa_merchant_request_id=$3, updated_at=now() where id=$1 returning *`,
      [pay.id, ids.checkoutId, ids.merchantRequestId]
    )
    if (config.mpesa.mode === 'mock') scheduleMock(updated)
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
