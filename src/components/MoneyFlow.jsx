import React, { useState } from 'react'
import { api } from '../api/client'
import { useApi } from '../api/hooks'
import { money } from '../lib/geo'
import { useStore } from '../lib/store'

// Does this provider take item money directly (own paybill/till)? -> { mode, methods }
export function useProviderPay(providerId) {
  const { data } = useApi(providerId ? `/payments/provider/${providerId}` : null, undefined, { deps: [providerId], skip: !providerId })
  return data || { mode: 'platform', methods: [] }
}
export const usePayConfig = () => useApi('/payments/config').data

const label = { paybill: 'Paybill', till: 'Till (Buy Goods)', phone: 'Send Money to' }
function Copy({ text, what = 'Copied' }) {
  const { toast } = useStore()
  const go = async () => { try { await navigator.clipboard.writeText(String(text)); toast(what, 'ok') } catch { toast(String(text), 'ok') } }
  return <button type="button" className="chip sm" onClick={go} aria-label={'Copy ' + text}>Copy</button>
}

// "Where your money goes" - items -> shop, delivery -> rider, service fee -> Shughuli, following the order's payment mode.
export function MoneyBreakdown({ q, direct, shopName, custom, itemsAmount }) {
  const cfg = usePayConfig()
  if (!q || cfg?.display?.showBreakdown === false) return null
  const items = itemsAmount ?? q.budget ?? 0
  const rider = (q.delivery || 0) + (q.night || 0)
  const rows = []
  if (items > 0) rows.push(direct
    ? ['🏪', `Items ${money(items)}`, `Paid by you straight to ${shopName || 'the shop'} (their paybill/till). Not charged by Shughuli.`]
    : custom ? ['🏪', `Items up to ${money(items)}`, 'Held by Shughuli. Your rider pays the shop; any unused money is refunded to your wallet.']
      : ['🏪', `Items ${money(items)}`, `Held safely by Shughuli, released to ${shopName || 'the shop'} when your rider collects the goods.`])
  if (q.servicePrice > 0) rows.push(['🧺', `Service ${money(q.servicePrice)}`, `Goes to ${shopName || 'the provider'} once the work is done.`])
  rows.push(['🏍️', `Delivery ${money(rider)}`, 'Goes to your rider.'])
  rows.push(['🏦', `Service fee ${money(q.fee)}`, 'Kept by Shughuli to run the app and support you.'])
  return <div className="card small stack" data-testid="money-flow" style={{ gap: 6 }}>
    <b>Where your money goes</b>
    {rows.map(([e, t, d], i) => <div key={i} className="row gap10" style={{ alignItems: 'flex-start' }}><span aria-hidden>{e}</span><span><b>{t}</b><div className="muted small">{d}</div></span></div>)}
    {direct && <div className="small"><b>You pay Shughuli now: {money(q.total - items)}</b> (delivery + fee).</div>}
  </div>
}

// The shop's own payment details, with copy buttons; order = null at checkout (code not known yet).
export function DirectPayCard({ shopName, methods, amount, order, onPaid }) {
  const { toast } = useStore()
  const [code, setCode] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const account = order?.id
  const c = code.trim().toUpperCase()
  const valid = /^[A-Z0-9]{10}$/.test(c)
  const send = async () => {
    setBusy(true); setErr('')
    try { const o = await api.post(`/orders/${order.id}/direct-paid`, { mpesaCode: c }); toast('Thanks - the shop will confirm your payment', 'ok'); onPaid?.(o) } catch (e) { setErr(e.fields?.mpesaCode || e.message) } finally { setBusy(false) }
  }
  const confirmed = !!order?.shopPaymentConfirmedAt
  return <div className="card stack" data-testid="direct-pay" style={{ borderColor: 'var(--g)' }}>
    <b>💳 Pay {shopName || 'the shop'} for your items</b>
    <div className="muted small">This shop collects its own money. Pay <b>{money(amount)}</b> with M-Pesa to:</div>
    {(methods || []).map((m, i) => (
      <div key={i} className="card small stack" style={{ gap: 4 }}>
        <div className="row between"><span className="muted">{label[m.type]}</span><span className="row gap8"><b className="mono" style={{ fontSize: 18 }}>{m.number}</b><Copy text={m.number} what={`${label[m.type]} copied`} /></span></div>
        {m.type === 'paybill' && <div className="row between"><span className="muted">Account</span><span className="row gap8"><b className="mono">{account || 'your order code (shown after you order)'}</b>{account && <Copy text={account} what="Account copied" />}</span></div>}
        {m.type === 'phone' && m.name && <div className="row between"><span className="muted">Name</span><b>{m.name}</b></div>}
        <div className="row between"><span className="muted">Amount</span><span className="row gap8"><b>{money(amount)}</b><Copy text={amount} what="Amount copied" /></span></div>
      </div>))}
    {order && !confirmed && (order.mpesaCode && order.directPaidAt
      ? <div className="pill-note">✔ You sent M-Pesa code <b className="mono">{order.mpesaCode}</b>. Waiting for {shopName || 'the shop'} to confirm.</div>
      : <div className="stack" style={{ gap: 6 }}>
        <label className="small" htmlFor="mcode">After paying, enter the M-Pesa confirmation code from the SMS</label>
        <input id="mcode" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. SKL4X9Q2AB" maxLength={10} autoCapitalize="characters" aria-invalid={!!code && !valid} />
        {code && !valid && <small className="err">The code is 10 letters and numbers.</small>}
        {err && <small className="err" role="alert">{err}</small>}
        <button className="btn full" disabled={!valid || busy} onClick={send}>{busy ? 'Sending…' : 'I have paid'}</button>
      </div>)}
    {confirmed && <div className="pill-note green">✔ {shopName || 'The shop'} confirmed your payment.</div>}
    {order && <small className="muted">Your rider only collects the goods after the shop confirms your payment.</small>}
  </div>
}
