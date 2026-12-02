import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useStore } from '../lib/store'
import { useAuth } from '../auth/AuthProvider'
import { useApi } from '../api/hooks'
import { api } from '../api/client'
import { ago, fmtDate } from '../lib/geo'
import { Empty, ErrorBox, Skeleton } from '../components/ui'

/* ---------- notifications ---------- */
export function Notifications() {
  const { notifs, reloadNotifs, user } = useAuth()
  const nav = useNavigate()
  useEffect(() => { reloadNotifs() }, []) // eslint-disable-line
  const open = async (n) => {
    if (!n.read) { await api.post('/me/notifications/read', { ids: [n.id] }).catch(() => {}); reloadNotifs() }
    const d = n.data || {}
    if (d.orderId) return nav(user?.roles?.includes('admin') && n.type === 'admin' ? `/admin/orders?id=${d.orderId}` : `/track/${d.orderId}`)
    if (n.type === 'admin' && user?.roles?.includes('admin')) {
      if (d.providerId) return nav(`/admin/providers?id=${d.providerId}`)
      if (d.payoutId) return nav('/admin/payments')
      return nav('/admin')
    }
    if (d.ticketId) return nav('/me')
    if (d.postId) return nav('/feed')
    if (n.type === 'provider' || d.providerId) return nav('/partner')
  }
  const all = async () => { await api.post('/me/notifications/read', {}).catch(() => {}); reloadNotifs() }
  return (
    <div className="page">
      <div className="row between"><h1 className="h1">Notifications</h1>{notifs.unread > 0 && <button className="linkbtn" onClick={all}>Mark all read</button>}</div>
      {notifs.items.length === 0 && <Empty emoji="🔔" text="You are all caught up." />}
      <div className="stack">{notifs.items.map((n) => (
        <button key={n.id} className={'card notif ' + (n.read ? '' : 'unread')} onClick={() => open(n)}>
          <div className="row between"><b>{n.title}</b><span className="muted small">{ago(n.createdAt)}</span></div>{n.body && <div className="small muted">{n.body}</div>}
        </button>))}</div>
    </div>
  )
}

/* ---------- saved addresses ---------- */
export function Addresses() {
  const nav = useNavigate()
  const { catalog, locate, toast } = useStore()
  const { data, loading, error, reload } = useApi('/me/addresses')
  const blank = { label: '', areaId: '', lat: null, lng: null, landmark: '', isDefault: false }
  const [f, setF] = useState(null)
  const [id, setId] = useState(null)
  const [err, setErr] = useState('')
  const area = (aid) => catalog.areas?.find((a) => a.id === aid)
  const setArea = (aid) => { const a = area(aid); setF({ ...f, areaId: aid, lat: a?.lat ?? f.lat, lng: a?.lng ?? f.lng }) }
  const gps = async () => { try { const g = await locate(); setF((x) => ({ ...x, lat: g.lat, lng: g.lng })) } catch (e) { setErr(e.message) } }
  const save = async (e) => {
    e.preventDefault(); setErr('')
    if (f.lat == null) return setErr('Choose an area or use your GPS location.')
    try {
      const body = { label: f.label, areaId: f.areaId || null, lat: f.lat, lng: f.lng, landmark: f.landmark || null, isDefault: f.isDefault }
      if (id) await api.patch(`/me/addresses/${id}`, body); else await api.post('/me/addresses', body)
      setF(null); setId(null); reload(); toast('Address saved', 'ok')
    } catch (e2) { setErr(e2.message) }
  }
  const del = async (a) => { if (!window.confirm(`Delete “${a.label}”?`)) return; try { await api.del(`/me/addresses/${a.id}`); reload() } catch (e) { toast(e.message, 'err') } }
  const def = async (a) => { try { await api.patch(`/me/addresses/${a.id}`, { isDefault: true }); reload() } catch (e) { toast(e.message, 'err') } }
  return (
    <div className="page">
      <button className="back" onClick={() => nav('/me')}>← Me</button>
      <h1 className="h1">Saved addresses</h1>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data && <Skeleton h={64} n={2} />}
      {data?.length === 0 && !f && <Empty emoji="📍" text="No saved addresses yet. Add Home or Work to order faster." />}
      <div className="stack">{(data || []).map((a) => (
        <div key={a.id} className="card"><div className="row between"><b>{a.label} {a.isDefault && <span className="chip sm on">Default</span>}</b><span className="muted small">{area(a.areaId)?.name || ''}</span></div>
          {a.landmark && <div className="small muted">{a.landmark}</div>}
          <div className="row gap8" style={{ marginTop: 8 }}><button className="btn sm ghost" onClick={() => { setId(a.id); setF({ label: a.label, areaId: a.areaId || '', lat: a.lat, lng: a.lng, landmark: a.landmark || '', isDefault: a.isDefault }) }}>Edit</button>
            {!a.isDefault && <button className="btn sm ghost" onClick={() => def(a)}>Make default</button>}<button className="btn sm ghost" onClick={() => del(a)}>Delete</button></div></div>))}</div>
      {f ? (
        <form className="card stack" onSubmit={save}>
          <b>{id ? 'Edit address' : 'New address'}</b>
          <div className="field"><label htmlFor="al">Name</label><input id="al" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="Home, Work, Mama’s…" required /></div>
          <div className="locrow"><select value={f.areaId} onChange={(e) => setArea(e.target.value)} aria-label="Area"><option value="">Area…</option>{(catalog.areas || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select><button type="button" className="btn ghost sm" onClick={gps}>📡 GPS</button></div>
          <input value={f.landmark} onChange={(e) => setF({ ...f, landmark: e.target.value })} placeholder="Landmark, house no., gate colour" aria-label="Landmark" />
          <label className="check"><input type="checkbox" checked={f.isDefault} onChange={(e) => setF({ ...f, isDefault: e.target.checked })} /> Make default</label>
          {f.lat != null && <span className="small green">✓ Location set</span>}
          {err && <p className="err small" role="alert">{err}</p>}
          <div className="row gap8"><button className="btn grow">Save</button><button type="button" className="btn ghost" onClick={() => { setF(null); setId(null); setErr('') }}>Cancel</button></div>
        </form>
      ) : <button className="btn full" onClick={() => { setF(blank); setId(null) }}>＋ Add address</button>}
    </div>
  )
}

/* ---------- support ---------- */
export function Support() {
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const { toast } = useStore()
  const { data, loading, error, reload } = useApi('/tickets')
  const [f, setF] = useState({ subject: sp.get('subject') || '', message: '', orderId: sp.get('order') || '' })
  const [open, setOpen] = useState(!!(sp.get('order') || sp.get('subject')))
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try { const t = await api.post('/tickets', { subject: f.subject, message: f.message, ...(f.orderId ? { orderId: f.orderId.toUpperCase() } : {}) }); toast('Ticket sent', 'ok'); nav(`/me/support/${t.id}`) } catch (e2) { setErr(e2.message) } finally { setBusy(false) }
  }
  return (
    <div className="page">
      <button className="back" onClick={() => nav('/me')}>← Me</button>
      <h1 className="h1">Help & support</h1>
      <div className="row gap8"><Link className="btn ghost sm" to="/page/faq">FAQ</Link><Link className="btn ghost sm" to="/page/how-to-use">How it works</Link><Link className="btn ghost sm" to="/page/contact">Contact</Link></div>
      {open ? (
        <form className="card stack" onSubmit={submit}>
          <b>New ticket</b>
          <div className="field"><label htmlFor="ts">Subject</label><input id="ts" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} required minLength={3} /></div>
          <div className="field"><label htmlFor="to">Order number (optional)</label><input id="to" value={f.orderId} onChange={(e) => setF({ ...f, orderId: e.target.value })} placeholder="e.g. SH4K2P" /></div>
          <div className="field"><label htmlFor="tm">How can we help?</label><textarea id="tm" rows={4} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} required /></div>
          {err && <p className="err small" role="alert">{err}</p>}
          <button className="btn full" disabled={busy}>{busy ? 'Sending…' : 'Send'}</button>
        </form>
      ) : <button className="btn full" onClick={() => setOpen(true)}>＋ New ticket</button>}
      <div className="section-h"><h2>My tickets</h2></div>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data && <Skeleton h={60} n={2} />}
      {data?.length === 0 && <Empty emoji="💬" text="No tickets yet." />}
      <div className="stack">{(data || []).map((t) => <Link key={t.id} to={`/me/support/${t.id}`} className="card"><div className="row between"><b>{t.subject}</b><span className={'chip sm ' + (t.status === 'open' ? 'on' : '')}>{t.status}</span></div><div className="small muted">{t.lastMessage}</div><div className="small muted">{fmtDate(t.updatedAt)}</div></Link>)}</div>
    </div>
  )
}

export function SupportThread() {
  const { id } = useParams()
  const nav = useNavigate()
  const { data, loading, error, reload } = useApi(`/tickets/${id}`, undefined, { deps: [id] })
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const send = async (e) => {
    e.preventDefault(); setErr('')
    try { await api.post(`/tickets/${id}/messages`, { body: text }); setText(''); reload() } catch (e2) { setErr(e2.message) }
  }
  return (
    <div className="page">
      <button className="back" onClick={() => nav('/me/support')}>← Support</button>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data && <Skeleton h={80} n={2} />}
      {data && (<>
        <div className="row between"><h1 className="h1">{data.subject}</h1><span className="chip sm">{data.status}</span></div>
        <div className="stack">{data.messages.map((m) => <div key={m.id} className={'bubble ' + (m.isStaff ? 'staff' : 'me')}><b className="small">{m.author}</b><div>{m.body}</div><span className="muted small">{ago(m.createdAt)}</span></div>)}</div>
        {data.status !== 'closed' ? (
          <form className="stack" onSubmit={send}><textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a reply…" aria-label="Reply" required />{err && <p className="err small" role="alert">{err}</p>}<button className="btn full">Send reply</button></form>
        ) : <p className="muted">This ticket is closed.</p>}
      </>)}
    </div>
  )
}
