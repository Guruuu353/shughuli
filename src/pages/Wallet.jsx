import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import { useAuth } from '../auth/AuthProvider'
import { useApi, useSocketEvent } from '../api/hooks'
import { api } from '../api/client'
import { money, validPhone } from '../lib/geo'
import PaySheet from '../components/PaySheet'
import { Empty, ErrorBox, Skeleton } from '../components/ui'

const KIND = { topup: ['Top-up', '⬆️'], order_payment: ['Order payment', '🧾'], refund: ['Refund', '↩️'], earning: ['Earning', '💰'], commission: ['Commission', '✂️'], reimbursement: ['Reimbursement', '🔁'], payout: ['Payout', '🏦'] }
const FILTERS = [['all', 'All'], ['in', 'Money in'], ['out', 'Money out']]
const dayLabel = (d) => {
  const x = new Date(d), t = new Date()
  const days = Math.round((new Date(t.toDateString()) - new Date(x.toDateString())) / 86400000)
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : x.toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', year: x.getFullYear() === t.getFullYear() ? undefined : 'numeric' })
}

function Transactions({ rows }) {
  const nav = useNavigate()
  const [f, setF] = useState('all')
  const shown = rows.filter((x) => f === 'all' || (f === 'in' ? x.amount >= 0 : x.amount < 0))
  const days = []
  for (const x of shown) {
    const d = dayLabel(x.createdAt)
    if (days[days.length - 1]?.d !== d) days.push({ d, rows: [] })
    days[days.length - 1].rows.push(x)
  }
  const sum = (test) => rows.filter(test).reduce((a, x) => a + Math.abs(x.amount), 0)
  return (
    <>
      <div className="tx-sum"><div><small>Money in</small><b className="green">+{money(sum((x) => x.amount >= 0))}</b></div><div><small>Money out</small><b>−{money(sum((x) => x.amount < 0))}</b></div></div>
      <div className="seg full" role="group" aria-label="Filter">{FILTERS.map(([k, l]) => <button type="button" key={k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{l}</button>)}</div>
      {shown.length === 0 && <Empty emoji="👛" text="Nothing here yet." />}
      {days.map((g) => (
        <React.Fragment key={g.d + g.rows[0].id}>
          <div className="tx-day">{g.d}</div>
          <div className="tx-list">{g.rows.map((x) => (
            <button type="button" key={x.id} className="tx" onClick={() => x.orderId && nav(`/track/${x.orderId}`)}>
              <span className={'tx-ic ' + (x.amount >= 0 ? 'in' : '')} aria-hidden="true">{KIND[x.kind]?.[1] || '💳'}</span>
              <span style={{ minWidth: 0 }}><b>{KIND[x.kind]?.[0] || x.kind}</b><small>{x.note || (x.orderId ? `Order ${x.orderId}` : '')}</small><small>{new Date(x.createdAt).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}{x.orderId ? ` · #${x.orderId}` : ''}</small></span>
              <span className="tx-amt"><span className={x.amount >= 0 ? 'green' : ''}>{x.amount >= 0 ? '+' : '−'}{money(Math.abs(x.amount))}</span><small>bal {money(x.balanceAfter)}</small></span>
            </button>))}</div>
        </React.Fragment>
      ))}
    </>
  )
}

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
      {data && data.ledger.length > 0 && <Transactions rows={data.ledger} />}
      {pay && <PaySheet paymentId={pay.id} amount={pay.amount} phone={phone} onSuccess={() => { setPay(null); toast('Wallet topped up', 'ok'); reload(); refresh().catch(() => {}) }} onClose={() => { setPay(null); reload() }} onRetry={() => { setPay(null); start() }} />}
    </div>
  )
}
