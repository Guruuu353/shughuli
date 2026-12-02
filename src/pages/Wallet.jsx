import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import { useAuth } from '../auth/AuthProvider'
import { useApi, useSocketEvent } from '../api/hooks'
import { api } from '../api/client'
import { money, fmtDate, validPhone } from '../lib/geo'
import PaySheet from '../components/PaySheet'
import { Empty, ErrorBox, Skeleton } from '../components/ui'

const KIND = { topup: 'Top-up', order_payment: 'Order payment', refund: 'Refund', earning: 'Earning', commission: 'Commission', reimbursement: 'Reimbursement', payout: 'Payout' }

export default function Wallet() {
  const nav = useNavigate()
  const { user, refresh } = useAuth()
  const { toast } = useStore()
  const { data, loading, error, reload } = useApi('/wallet', { limit: 50 })
  useSocketEvent('wallet:update', () => { reload(); refresh().catch(() => {}) })
  const [amt, setAmt] = useState(1000)
  const [phone, setPhone] = useState(user?.phone ? '0' + String(user.phone).replace(/^254/, '') : '')
  const [pay, setPay] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const start = async () => {
    setErr('')
    if (!validPhone(phone)) return setErr('Enter a valid Safaricom/Airtel number, e.g. 0712 345 678.')
    if (!Number.isInteger(Number(amt)) || amt < 10 || amt > 150000) return setErr('Top up between KES 10 and KES 150,000.')
    setBusy(true)
    try { const p = await api.post('/wallet/topup', { amount: Number(amt), phone }); setPay({ id: p.id, amount: p.amount }) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <div className="page">
      <button className="back" onClick={() => nav(-1)}>← Back</button>
      <div className="wallet-card"><span>Wallet balance</span><h1>{money(data?.balance ?? user.walletBalance)}</h1><small>Used for orders, refunds of unused item budgets and rewards.</small></div>
      <div className="field"><label>Top up with M-Pesa</label>
        <div className="seg full" role="group">{[500, 1000, 2000, 5000].map((n) => <button key={n} className={amt === n ? 'on' : ''} onClick={() => setAmt(n)}>{n.toLocaleString()}</button>)}</div>
        <input type="number" inputMode="numeric" value={amt} onChange={(e) => setAmt(Number(e.target.value))} aria-label="Amount" /></div>
      <div className="field"><label htmlFor="wph">M-Pesa number</label><input id="wph" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" /></div>
      {err && <p className="err small" role="alert">{err}</p>}
      <button className="btn full" onClick={start} disabled={busy}>{busy ? 'Sending…' : `Top up ${money(amt)}`}</button>
      {(data?.pendingTopups || []).length > 0 && <div className="pill-note">A top-up is waiting for your M-Pesa PIN.</div>}
      <div className="section-h"><h2>Transactions</h2></div>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data && <Skeleton h={58} n={4} />}
      {data && data.ledger.length === 0 && <Empty emoji="👛" text="No transactions yet." />}
      <div className="stack">{(data?.ledger || []).map((x) => (
        <div key={x.id} className="card row between small"><div><b>{KIND[x.kind] || x.kind}</b><div className="muted">{x.note || (x.orderId && `Order ${x.orderId}`) || ''}</div><div className="muted">{fmtDate(x.createdAt)}</div></div>
          <div className="right"><b className={x.amount >= 0 ? 'green' : ''}>{x.amount >= 0 ? '+' : '−'}{money(Math.abs(x.amount))}</b><div className="muted">bal {money(x.balanceAfter)}</div></div></div>))}</div>
      {pay && <PaySheet paymentId={pay.id} amount={pay.amount} phone={phone} onSuccess={() => { setPay(null); toast('Wallet topped up', 'ok'); reload(); refresh().catch(() => {}) }} onClose={() => { setPay(null); reload() }} onRetry={() => { setPay(null); start() }} />}
    </div>
  )
}
