import React, { useMemo, useState } from 'react'
import PushCard from '../components/PushCard'
import { useTheme } from '../lib/theme'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { useApi } from '../api/hooks'
import { useAuth, useConfig } from '../auth/AuthProvider'
import { usePartner } from './ctx'
import { ago, errMsg, money, useToast, when } from './lib'
import { Area, BarChart, BarLabels, Empty, ErrorBox, Loading, Progress, Sheet, TextIn, Field } from './ui'
import { PayExplainer, SecPayment, validatePayment, validateVehicles } from './payments'
import { completeness, fromProvider, isRiderType, toPayload, catsFor, SecBasics, SecDetails, SecDocs, SecHours, SecLocation, SecMedia, SecPayout, SecVehicle, TYPES } from './forms'

/* =============================== PROFILE =============================== */
const SECTIONS = (rid, type) => (rid ? [['basics', 'About you'], ['vehicle', 'Vehicle & details'], ['docs', 'Documents'], ['payout', 'Payout']] : [['basics', 'Basics'], ['media', 'Logo & photos'], ['details', type === 'service' ? 'Services & rates' : type === 'laundry' ? 'Laundry details' : 'Shop details'], ['location', 'Location'], ['hours', 'Opening hours'], ['payments', 'Payments'], ['docs', 'Documents'], ['payout', 'Payout']])
export function ProfilePage() {
  const { provider, reload } = usePartner()
  const { user } = useAuth()
  const cfg = useConfig()
  const toast = useToast()
  const areas = useApi('/areas'), cats = useApi('/categories')
  const orig = useMemo(() => fromProvider(provider, user), [provider, user])
  const [f, setF] = useState(orig)
  const [err, setErr] = useState({})
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState('basics')
  const rid = isRiderType(provider.type)
  const set = (p) => setF((x) => ({ ...x, ...p }))
  const dirty = JSON.stringify(f) !== JSON.stringify(orig)
  const c = completeness(f)
  const save = async () => {
    const ve = rid ? validateVehicles(f.vehicles || [], provider.type) : validatePayment(f.payment)
    if (Object.keys(ve).length) { setErr(ve); setOpen(rid ? 'vehicle' : 'payments'); return toast('Please fix the highlighted fields', 'err') }
    setBusy(true); setErr({})
    try {
      await api.patch('/provider/me', toPayload(f, { orig }))
      toast('Profile saved'); await reload()
    } catch (e) { if (e.fields) setErr(e.fields); toast(errMsg(e), 'err') } finally { setBusy(false) }
  }
  return (
    <div className="page pt-page">
      <h1 className="h1">My profile</h1>
      <div className="card stack">
        <div className="row between"><b>Profile completeness</b><b className="green">{c.pct}%</b></div><Progress pct={c.pct} />
        {c.missing.length ? <p className="small muted">Add: {c.missing.join(' · ')}</p> : <p className="small green">Your profile is complete 🎉</p>}
        {provider.status !== 'approved' && <p className="pill-note">Status: {provider.status}. You can keep improving your profile while we review it.</p>}
      </div>
      {SECTIONS(rid, provider.type).map(([k, label]) => (
        <div key={k} className="card pt-acc">
          <button className="pt-acc-h" onClick={() => setOpen(open === k ? '' : k)} aria-expanded={open === k}><b>{label}</b><span>{open === k ? '▾' : '▸'}</span></button>
          {open === k && <div className="pt-acc-b">
            {k === 'basics' && <SecBasics f={f} set={set} err={err} />}
            {k === 'media' && <SecMedia f={f} set={set} />}
            {k === 'details' && <SecDetails f={f} set={set} cats={catsFor(cats.data, provider.type)} err={err} />}
            {k === 'vehicle' && <><SecVehicle f={f} set={set} cfg={cfg} err={err} /><SecDetails f={f} set={set} /><SecMedia f={f} set={set} /></>}
            {k === 'location' && <SecLocation f={f} set={set} areas={areas.data || []} err={err} />}
            {k === 'hours' && <SecHours f={f} set={set} />}
            {k === 'docs' && <SecDocs f={f} set={set} err={err} />}
            {k === 'payments' && <SecPayment f={f} set={set} err={err} />}
            {k === 'payout' && <><SecPayout f={f} set={set} err={err} />{rid && <PayExplainer rider />}</>}
          </div>}
        </div>
      ))}
      <div className="pt-savebar"><span className="small muted">{dirty ? 'Unsaved changes' : 'All changes saved'}</span><button className="btn" disabled={!dirty || busy} onClick={save}>{busy ? 'Saving…' : 'Save changes'}</button></div>
    </div>
  )
}

/* =============================== EARNINGS =============================== */
const KIND = { earning: 'Earning', commission: 'Commission', payout: 'Payout', topup: 'Top-up', cash: 'Cash settled', refund: 'Refund', payment: 'Payment', adjustment: 'Adjustment' }
export function EarningsPage() {
  const { provider } = usePartner()
  const cfg = useConfig()
  const rid = isRiderType(provider.type)
  const e = useApi('/provider/earnings')
  const po = useApi('/provider/payouts')
  const cash = useApi('/rider/earnings', undefined, { skip: !rid })
  const [req, setReq] = useState(false)
  const rinfo = rid ? cash.data : null
  const minP = rinfo?.minPayout ?? null
  const [tab, setTab] = useState('ledger')
  const d = e.data
  const tiers = cfg?.tiers || {}, comm = cfg?.commission || {}
  const next = d?.tier === 'starter' ? 'pro' : d?.tier === 'pro' ? 'business' : null
  return (
    <div className="page pt-page">
      <h1 className="h1">Earnings</h1>
      {e.loading && !d ? <Loading /> : e.error && !d ? <ErrorBox error={e.error} onRetry={e.reload} /> : d && (
        <>
          <div className="card earn pt-earn">
            <span className="muted">Available to withdraw</span><b className="earn-n">{money(d.available)}</b>
            <span className="small">Wallet {money(d.balance)}{d.held > 0 ? ` · ${money(d.held)} in pending payouts` : ''}</span>
             {!(rinfo?.payoutMode === 'instant') && <button className="btn sm" style={{ background: '#fff', color: 'var(--g)', alignSelf: 'flex-start' }} disabled={provider.status !== 'approved' || d.available < (minP ?? d.minPayout)} onClick={() => setReq(true)}>{rid ? 'Request pay' : 'Request payout'}</button>}
            {rinfo?.payoutMode === 'instant' && <small className="muted">Payouts are created automatically after each delivery.</small>}
            {d.available < (minP ?? d.minPayout) && <small className="muted">Minimum payout is {money(minP ?? d.minPayout)}</small>}
          </div>
          <div className="kv big"><div><b>{money(d.today)}</b><span>Today</span></div><div><b>{money(d.week)}</b><span>7 days</span></div><div><b>{money(d.month)}</b><span>This month</span></div></div>
          <div className="kv big"><div><b>{d.jobs}</b><span>Completed</span></div><div><b>{money(d.total)}</b><span>All-time</span></div><div><b>{d.inProgress ?? 0}</b><span>In progress</span></div></div>
          {rid && d.cashOwing > 0 && <div className="card" style={{ borderColor: 'var(--a)', background: '#FFF8E8' }}><b>💵 Cash owed to Shughuli: {money(d.cashOwing)}</b><p className="small muted">Cash you collected on delivery. It is settled against your earnings or must be paid in as agreed in the Rider Agreement.</p></div>}
          <div className="card stack">
            <div className="row between"><b>Commission tier</b><span className="pt-pill cap green">{d.tier}</span></div>
            <p className="small">Shughuli keeps <b>{comm[d.tier] ?? '-'}%</b> of the delivery/service price. Tiers: {Object.entries(comm).map(([k, v]) => `${k} ${v}%`).join(' · ')}.</p>
            {next && tiers[next] && <p className="small muted">Reach <b>{next}</b> ({comm[next]}%) with {tiers[next].minJobs}+ completed jobs and a {tiers[next].minRating}+ rating. You have {provider.jobsDone} jobs and {Number(provider.ratingAvg || 0).toFixed(1)} rating.</p>}
          </div>
          <div className="seg full"><button className={tab === 'ledger' ? 'on' : ''} onClick={() => setTab('ledger')}>Ledger</button><button className={tab === 'payouts' ? 'on' : ''} onClick={() => setTab('payouts')}>Payouts</button><button className={tab === 'jobs' ? 'on' : ''} onClick={() => setTab('jobs')}>Recent jobs</button>{rid && <button className={tab === 'cash' ? 'on' : ''} onClick={() => setTab('cash')}>Cash</button>}</div>
          {tab === 'ledger' && (d.ledger.length ? <div className="card pt-list">{d.ledger.map((l) => <div key={l.id} className="pt-li"><div className="grow"><b className="small">{KIND[l.kind] || l.kind}</b><div className="muted small">{l.note || (l.orderId ? '#' + l.orderId : '')} · {when(l.createdAt)}</div></div><div className="right"><b className={l.amount < 0 ? 'err' : 'green'}>{l.amount < 0 ? '-' : '+'}{money(Math.abs(l.amount))}</b><div className="muted small">bal {money(l.balanceAfter)}</div></div></div>)}</div> : <Empty icon="🧾" title="No transactions yet" />)}
          {tab === 'payouts' && (po.loading && !po.data ? <Loading /> : (po.data || []).length ? <div className="card pt-list">{po.data.map((p) => <div key={p.id} className="pt-li"><div className="grow"><b>{money(p.amount)}</b><div className="muted small">Requested {when(p.requestedAt)}{p.mpesaRef ? ' · ' + p.mpesaRef : ''}</div>{p.note && <div className="small muted">{p.note}</div>}</div><span className={'pt-pill cap ' + (p.status === 'paid' ? 'green' : p.status === 'rejected' || p.status === 'failed' ? 'red' : 'amber')}>{p.status}</span></div>)}</div> : <Empty icon="💸" title="No payouts yet" text="Request a payout once you have more than the minimum available." />)}
          {tab === 'jobs' && (d.recent.length ? <div className="card pt-list">{d.recent.map((j) => <div key={j.id} className="pt-li"><div className="grow"><b className="small">#{j.id}</b><div className="muted small">{j.categoryId} · {when(j.deliveredAt)}</div></div><b className="green">{money(j.earning)}</b></div>)}</div> : <Empty icon="📦" title="No completed jobs yet" />)}
          {tab === 'cash' && (cash.data?.cash?.length ? <div className="card pt-list">{cash.data.cash.map((c, i) => <div key={i} className="pt-li"><div className="grow"><b className="small">#{c.orderId}</b><div className="muted small">{when(c.createdAt)}</div></div><b>{money(c.amount)}</b><span className={'pt-pill cap ' + (c.status === 'owing' ? 'amber' : 'green')}>{c.status}</span></div>)}</div> : <Empty icon="💵" title="No cash collections" />)}
        </>
      )}
      {req && d && <PayoutSheet d={{ ...d, minPayout: minP ?? d.minPayout }} rid={rid} provider={provider} onClose={() => setReq(false)} onDone={() => { setReq(false); e.reload(); po.reload(); setTab('payouts') }} />}
    </div>
  )
}
function PayoutSheet({ d, provider, rid, onClose, onDone }) {
  const toast = useToast()
  const [amount, setAmount] = useState(String(d.available))
  const [phone, setPhone] = useState(provider.payout?.phone || '')
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    try { await (rid ? api.post('/rider/payouts/request', { amount: Number(amount) }) : api.post('/provider/payouts', { amount: Number(amount), method: { method: 'mpesa', phone } })); toast('Payout requested'); onDone() } catch (e) { toast(errMsg(e), 'err') } finally { setBusy(false) }
  }
  return (
    <Sheet title="Request payout" onClose={onClose}>
      <p className="muted small">Paid by M-Pesa after admin approval. Available: {money(d.available)} · minimum {money(d.minPayout)}.</p>
      <TextIn label="Amount (KES)" type="number" value={amount} onChange={setAmount} min={d.minPayout} max={d.available} />
      <TextIn label="M-Pesa number" value={phone} onChange={setPhone} inputMode="tel" />
      <button className="btn full" disabled={busy || Number(amount) < d.minPayout || Number(amount) > d.available} onClick={go}>{busy ? 'Requesting…' : `Withdraw ${money(amount)}`}</button>
    </Sheet>
  )
}

/* =============================== REVIEWS =============================== */
function ReplyBox({ v, onDone }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [txt, setTxt] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async () => {
    if (!txt.trim()) return
    setBusy(true)
    try { await api.post(`/provider/reviews/${v.id}/reply`, { reply: txt.trim() }); toast('Reply posted'); setOpen(false); onDone() } catch (e) { toast(errMsg(e), 'err') } finally { setBusy(false) }
  }
  if (!open) return <button className="linkbtn small" onClick={() => { setTxt(v.reply || ''); setOpen(true) }}>{v.reply ? 'Edit reply' : '↩ Reply'}</button>
  return <div className="stack"><textarea rows={2} maxLength={500} value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="Thank the customer or say what you will improve" />
    <div className="row gap8"><button className="btn sm" disabled={busy} onClick={send}>Post reply</button><button className="btn sm ghost" onClick={() => setOpen(false)}>Cancel</button></div></div>
}

export function ReviewsPage() {
  const { provider } = usePartner()
  const r = useApi(`/providers/${provider.id}/reviews`, { limit: 50 })
  return (
    <div className="page pt-page">
      <h1 className="h1">Reviews</h1>
      {provider.status !== 'approved' ? <Empty icon="⭐" title="No reviews yet" text="Reviews appear once you are approved and complete orders." /> : r.loading && !r.data ? <Loading /> : r.error ? <ErrorBox error={r.error} onRetry={r.reload} /> : (
        <>
          <div className="card row gap10"><b style={{ fontSize: 34 }}>{Number(r.data.rating || 0).toFixed(1)}</b><div><span className="stars">{'★'.repeat(Math.round(r.data.rating || 0))}</span><div className="muted small">{r.data.count} reviews</div></div></div>
          {r.data.items.length ? r.data.items.map((v) => (
            <div key={v.id} className="card stack"><div className="row between"><b className="small">{v.author}</b><span className="stars">{'★'.repeat(v.rating)}<span className="dim">{'★'.repeat(5 - v.rating)}</span></span></div>
              {v.comment && <p>{v.comment}</p>}{v.reply && <p className="pill-note"><b>Your reply:</b> {v.reply}</p>}<div className="row between"><span className="muted small">{ago(v.createdAt)}</span>{!isRiderType(provider.type) && <ReplyBox v={v} onDone={r.reload} />}</div></div>
          )) : <Empty icon="⭐" title="No reviews yet" text="Great service earns great reviews." />}
        </>
      )}
    </div>
  )
}

/* =============================== SUPPORT =============================== */
export function SupportPage() {
  const toast = useToast()
  const cfg = useConfig()
  const t = useApi('/tickets')
  const [make, setMake] = useState(false)
  const [view, setView] = useState(null)
  return (
    <div className="page pt-page">
      <div className="row between"><h1 className="h1">Support</h1><button className="btn sm" onClick={() => setMake(true)}>＋ New ticket</button></div>
      {cfg?.support && (cfg.support.phone || cfg.support.whatsapp) && <div className="card row gap10">{cfg.support.phone && <a className="btn ghost sm" href={'tel:' + cfg.support.phone}>📞 Call support</a>}{cfg.support.whatsapp && <a className="btn ghost sm" target="_blank" rel="noreferrer" href={'https://wa.me/' + cfg.support.whatsapp.replace(/\D/g, '')}>WhatsApp</a>}</div>}
      {t.loading && !t.data ? <Loading /> : t.error ? <ErrorBox error={t.error} onRetry={t.reload} /> : !(t.data || []).length ? <Empty icon="💬" title="No tickets" text="Need help with an order, payout or your account? Open a ticket."><button className="btn" onClick={() => setMake(true)}>Contact support</button></Empty> : (
        <div className="card pt-list">{t.data.map((x) => <button key={x.id} className="pt-li pt-linkrow" onClick={() => setView(x.id)}><div className="grow"><b className="small">{x.subject}</b><div className="muted small break">{x.lastMessage}</div></div><span className={'pt-pill cap ' + (x.status === 'open' ? 'amber' : x.status === 'resolved' ? 'green' : 'grey')}>{x.status}</span></button>)}</div>
      )}
      {make && <NewTicket onClose={() => setMake(false)} onDone={(id) => { setMake(false); t.reload(); setView(id) }} />}
      {view && <Thread id={view} onClose={() => { setView(null); t.reload() }} />}
    </div>
  )
}
function NewTicket({ onClose, onDone }) {
  const toast = useToast()
  const [f, setF] = useState({ subject: '', message: '', orderId: '' })
  const [busy, setBusy] = useState(false)
  const go = async () => { setBusy(true); try { const r = await api.post('/tickets', { subject: f.subject, message: f.message, orderId: f.orderId || undefined }); toast('Ticket sent'); onDone(r.id) } catch (e) { toast(errMsg(e), 'err') } finally { setBusy(false) } }
  return (
    <Sheet title="New support ticket" onClose={onClose}>
      <TextIn label="Subject" req value={f.subject} onChange={(v) => setF({ ...f, subject: v })} maxLength={150} />
      <TextIn label="Order number (optional)" value={f.orderId} onChange={(v) => setF({ ...f, orderId: v.toUpperCase() })} />
      <Area label="Message" req rows={4} value={f.message} onChange={(v) => setF({ ...f, message: v })} />
      <button className="btn full" disabled={busy || f.subject.trim().length < 3 || !f.message.trim()} onClick={go}>{busy ? 'Sending…' : 'Send'}</button>
    </Sheet>
  )
}
function Thread({ id, onClose }) {
  const toast = useToast()
  const { data, loading, error, reload } = useApi('/tickets/' + id)
  const [text, setText] = useState('')
  const send = async () => { try { await api.post(`/tickets/${id}/messages`, { body: text }); setText(''); reload() } catch (e) { toast(errMsg(e), 'err') } }
  return (
    <Sheet title={data?.subject || 'Ticket'} onClose={onClose}>
      {loading && !data ? <Loading /> : error ? <ErrorBox error={error} onRetry={reload} /> : (
        <>
          <div className="pt-thread">{data.messages.map((m) => <div key={m.id} className={'pt-msg' + (m.isStaff ? ' staff' : '')}><small className="muted">{m.author} · {ago(m.createdAt)}</small><p>{m.body}</p></div>)}</div>
          {data.status !== 'closed' ? <div className="row gap8"><input value={text} onChange={(e) => setText(e.target.value)} placeholder="Reply…" aria-label="Reply" /><button className="btn sm" disabled={!text.trim()} onClick={send}>Send</button></div> : <p className="muted small">This ticket is closed.</p>}
        </>
      )}
    </Sheet>
  )
}

/* =============================== STATS =============================== */
export function StatsPage() {
  const { provider } = usePartner()
  const rid = isRiderType(provider.type)
  const e = useApi('/provider/earnings')
  const o = useApi('/provider/orders', { status: 'all', limit: 50 }, { skip: rid })
  const days = useMemo(() => {
    const out = []
    for (let i = 6; i >= 0; i--) { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i); out.push({ key: d.toDateString(), label: d.toLocaleDateString('en-KE', { weekday: 'short' }).slice(0, 2), value: 0, jobs: 0 }) }
    ;(e.data?.recent || []).forEach((j) => { const k = new Date(j.deliveredAt).toDateString(); const d = out.find((x) => x.key === k); if (d) { d.value += j.earning; d.jobs++ } })
    return out
  }, [e.data])
  const counts = useMemo(() => { const m = {}; (o.data || []).forEach((x) => { m[x.status] = (m[x.status] || 0) + 1 }); return m }, [o.data])
  const total = (o.data || []).length
  const done = counts.delivered || 0, canc = counts.cancelled || 0
  return (
    <div className="page pt-page">
      <h1 className="h1">Stats</h1>
      {e.loading && !e.data ? <Loading /> : e.error ? <ErrorBox error={e.error} onRetry={e.reload} /> : (
        <>
          <div className="kv big"><div><b>{provider.jobsDone}</b><span>Jobs done</span></div><div><b>{Number(provider.ratingAvg || 0).toFixed(1)}★</b><span>{provider.ratingCount || 0} reviews</span></div><div><b>{provider.tier}</b><span>Tier</span></div></div>
          <div className="card stack"><b>Earnings, last 7 days</b><BarChart data={days} fmt={money} /><BarLabels data={days} /><p className="small muted">Total {money(days.reduce((a, d) => a + d.value, 0))} from {days.reduce((a, d) => a + d.jobs, 0)} jobs</p></div>
          <div className="card stack"><b>Jobs per day</b><BarChart data={days.map((d) => ({ ...d, value: d.jobs }))} color="var(--a)" /><BarLabels data={days} /></div>
          {!rid && total > 0 && <div className="card stack"><b>Your last {total} orders</b>
            {Object.entries(counts).map(([k, v]) => <div key={k} className="pt-hbar"><span className="small">{k.replace(/_/g, ' ')}</span><div className="bar"><i style={{ width: (v / total) * 100 + '%' }} /></div><b className="small">{v}</b></div>)}
            <p className="small muted">Completion rate {total ? Math.round((done / Math.max(1, done + canc)) * 100) : 0}% · cancelled {canc}</p></div>}
        </>
      )}
    </div>
  )
}

/* =============================== NOTIFICATIONS =============================== */
export function NotifPanel({ onClose }) {
  const { notifs, markNotifsRead } = useAuth()
  React.useEffect(() => { if (notifs.unread) markNotifsRead() }, []) // eslint-disable-line
  return (
    <Sheet title="Notifications" onClose={onClose}>
      {!notifs.items.length ? <Empty icon="🔔" title="You are all caught up" /> : <div className="pt-list">{notifs.items.map((n) => <div key={n.id} className="pt-li"><div className="grow"><b className="small">{n.title}</b>{n.body && <div className="muted small">{n.body}</div>}</div><span className="muted small">{ago(n.createdAt)}</span></div>)}</div>}
    </Sheet>
  )
}

function AppearanceCard() {
  const [theme, setTheme] = useTheme()
  return <div className="card row between"><b>🌗 Appearance</b><div className="seg" role="group" aria-label="Appearance">{[['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => <button key={k} type="button" className={theme === k ? 'on' : ''} aria-pressed={theme === k} onClick={() => setTheme(k)}>{l}</button>)}</div></div>
}
export function MorePage({ links }) {
  const { provider } = usePartner()
  const { signOut } = useAuth()
  return (
    <div className="page pt-page">
      <h1 className="h1">More</h1>
      <div className="card pt-list">{links.map(([to, icon, label]) => <Link key={to} to={to} className="pt-li"><span style={{ fontSize: 22 }}>{icon}</span><b className="grow">{label}</b><span className="muted">›</span></Link>)}</div>
      <AppearanceCard />
      <PushCard />
      <div className="card pt-list"><Link to="/page/how-to-provider" className="pt-li"><span>📘</span><b className="grow">Partner guide</b><span className="muted">›</span></Link><Link to={'/page/' + TYPES[provider.type].agreement} className="pt-li"><span>📄</span><b className="grow">Partner agreement</b><span className="muted">›</span></Link><Link to="/" className="pt-li"><span>🛍️</span><b className="grow">Switch to customer app</b><span className="muted">›</span></Link></div>
      <button className="btn ghost full" onClick={signOut}>Sign out</button>
    </div>
  )
}
