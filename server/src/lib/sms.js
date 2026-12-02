import { config } from '../config.js'

// Sends an SMS via Africa's Talking when AT_USERNAME / AT_API_KEY are set; otherwise logs it (development).
export async function sendSms(phone, message) {
  const { username, apiKey, sender } = config.sms
  if (!username || !apiKey) {
    console.log(`[sms:dev] to ${phone}: ${message}`)
    return { ok: true, dev: true }
  }
  const base = username === 'sandbox' ? 'https://api.sandbox.africastalking.com' : 'https://api.africastalking.com'
  const body = new URLSearchParams({ username, to: '+' + phone, message })
  if (sender) body.set('from', sender)
  const r = await fetch(`${base}/version1/messaging`, { method: 'POST', headers: { apiKey, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body })
  if (!r.ok) { console.error('[sms] failed', r.status, await r.text()); return { ok: false } }
  return { ok: true }
}
