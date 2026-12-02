import React, { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../lib/store'
import { useAuth, useConfig } from '../auth/AuthProvider'
import { useApi, useSocketEvent, useSocketRoom } from '../api/hooks'
import { api } from '../api/client'
import { STATUS, stepsFor } from '../lib/copy'
import { haversine, money, fmtDate, waLink } from '../lib/geo'
import { validPhone } from '../lib/geo'
import { MODE_SW } from '../config/app'
import MapView from '../components/MapView'
import PaySheet from '../components/PaySheet'
import LocPick, { toPlace } from '../components/LocPick'
import { Avatar, Empty, ErrorBox, Skeleton } from '../components/ui'

const reviewedKey = 'shughuli.reviewed'
const wasReviewed = (id) => { try { return (JSON.parse(localStorage.getItem(reviewedKey)) || []).includes(id) } catch { return false } }
const markReviewed = (id) => { try { localStorage.setItem(reviewedKey, JSON.stringify([...(JSON.parse(localStorage.getItem(reviewedKey)) || []), id].slice(-200))) } catch { /* ignore */ } }

function RateCard({ o, onDone }) {
  const { toast } = useStore()
  const [stars, setStars] = useState(0)
  const [rStars, setRStars] = useState(0)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const both = o.provider && o.leg === 'out' && o.rider
  const send = async () => {
    setBusy(true); setErr('')
    try {
      await api.post(`/orders/${o.id}/review`, { rating: stars, comment: comment.trim() || undefined, ...(both && rStars ? { riderRating: rStars } : {}) })
      markReviewed(o.id); toast('Thanks for your review!', 'ok'); onDone()
    } catch (e) { if (e.status === 409 || /already|unique|duplicate/i.test(e.message)) { markReviewed(o.id); onDone() } else setErr(e.message) } finally { setBusy(false) }
  }
  const Row = ({ v, set, label }) => <div className="rate" role="radiogroup" aria-label={label}>{[1, 2, 3, 4, 5].map((n) => <button type="button" key={n} className={v >= n ? 'on' : ''} onClick={() => set(n)} role="radio" aria-checked={v === n} aria-label={`${n} stars`}>★</button>)}</div>
  return (
    <div className="card center">
      <b>How was {o.provider && o.leg === 'out' ? o.provider.name : 'your rider'}?</b>
      <Row v={stars} set={setStars} label="Rating" />
      {both && <><div className="muted small">And your rider {o.rider.name}?</div><Row v={rStars} set={setRStars} label="Rider rating" /></>}
      <textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Say something about the service (optional)" aria-label="Review comment" />
      {err && <p className="err small" role="alert">{err}</p>}
      <button className="btn full" style={{ marginTop: 8 }} disabled={!stars || busy} onClick={send}>{busy ? 'Sending…' : 'Submit review'}</button>
    </div>
  )
}

function LaundryCard({ o, reload }) {
  const { toast } = useStore()
  const cfg = useConfig()
  const l = o.laundry
  const [busy, setBusy] = useState(false)
  const [other, setOther] = useState(null)
  const [err, setErr] = useState('')
  const hrs = cfg?.orders?.laundryPrepHours?.[l.speed || 'standard'] || 48
  const dueAt = o.deliveredAt ? new Date(new Date(o.deliveredAt).getTime() + hrs * 3600e3) : null
  const stage = l.stage
  const bring = async () => {
    setBusy(true); setErr('')
    try { const r = await api.post(`/orders/${o.id}/return`, other ? { returnTo: toPlace(other) } : {}); toast('Return trip arranged', 'ok'); reload(); window.location.assign(`/track/${r.id}`) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const steps = [['pickup', 'Collected from you'], ['at_laundry', 'Washing & drying'], ['ready', 'Ready'], ['returning', l.returnMode === 'self' ? 'Collected' : 'Returned to you']]
  const idx = stage === 'awaiting_collection' ? 2 : Math.max(0, steps.findIndex(([k]) => k === stage))
  return (
    <div className="card laundry">
      <b>🧺 Your laundry at {o.shop?.name || o.provider?.name}</b>
      {steps.map(([k, label], i) => <div key={k} className={'lstep ' + (i < idx ? 'done' : i === idx ? 'now' : '')}>{i < idx ? '✅' : i === idx ? (k === 'at_laundry' ? '🫧' : '🟢') : '⚪'} {label}{k === 'at_laundry' && stage === 'at_laundry' && dueAt ? ` · ready by about ${fmtDate(dueAt)}` : ''}</div>)}
      {stage === 'ready' && l.returnMode === 'auto' && <div className="pill-note">Arranging your return trip…</div>}
      {stage === 'ready' && l.returnMode !== 'auto' && l.returnMode !== 'self' && (
        <>
          <button className="btn full" disabled={busy} onClick={bring}>🚚 Bring it to {(other || l.returnTo)?.name || 'me'} now</button>
          {!other ? <button className="linkbtn" onClick={() => setOther({ key: '', name: '', lat: null, lng: null })}>Different address</button> : <LocPick label="Bring it to" value={other} onChange={setOther} />}
        </>
      )}
      {stage === 'awaiting_collection' && <div className="pill-note">Ready! Collect from <b>{o.shop?.name}</b>.</div>}
      {stage === 'returning' && o.returnOrder && <Link className="btn full" to={`/track/${o.returnOrder.id}`}>Track the return trip →</Link>}
      {err && <p className="err small" role="alert">{err}</p>}
    </div>
  )
}

export default function Track() {
  const { id } = useParams()
  const nav = useNavigate()
  const { user, refresh } = useAuth()
  const cfg = useConfig()
  const { toast, lang } = useStore()
  const { data: o, loading, error, reload } = useApi(`/orders/${id}`, undefined, { deps: [id] })
  const [pos, setPos] = useState(null)
  const [paying, setPaying] = useState(null)
  const [phone, setPhone] = useState(user?.phone ? '0' + String(user.phone).replace(/^254/, '') : '')
  const [cErr, setCErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [reviewed, setReviewed] = useState(() => wasReviewed(id))
  const ID = id.toUpperCase()
  useSocketRoom('order:join', 'order:leave', { id: ID })
  useSocketEvent('order:update', (p) => { if (p.id === ID || p.parentId === ID) reload() })
  useSocketEvent('rider:pos', (p) => { if (p.orderId === ID) setPos({ lat: p.lat, lng: p.lng, heading: p.heading }) })
  useEffect(() => { if (o?.rider?.position) setPos((p) => p || o.rider.position) }, [o?.rider?.position?.lat, o?.rider?.position?.lng]) // eslint-disable-line
  useEffect(() => { setReviewed(wasReviewed(id)) }, [id])
  // light fallback poll in case the socket is down
  useEffect(() => { const iv = setInterval(() => { if (document.visibilityState === 'visible') reload() }, 20000); return () => clearInterval(iv) }, [id]) // eslint-disable-line

  const markers = useMemo(() => {
    if (!o) return []
    const m = []
    if (o.pickup?.lat != null) m.push({ lat: o.pickup.lat, lng: o.pickup.lng, emoji: '🅰️', label: o.pickup.name })
    if (o.dropoff?.lat != null) m.push({ lat: o.dropoff.lat, lng: o.dropoff.lng, emoji: '🏠', label: o.dropoff.name })
    if (pos && ['assigned', 'picked_up', 'on_the_way'].includes(o.status)) m.push({ lat: pos.lat, lng: pos.lng, emoji: cfg?.modes?.[o.mode]?.emoji || '🏍️', label: o.rider?.name || 'Rider', cls: 'runner' })
    return m
  }, [o, pos, cfg])

  if (loading && !o) return <div className="page"><Skeleton h={300} /><Skeleton h={80} n={3} /></div>
  if (error && !o) return <div className="page"><button className="back" onClick={() => nav('/orders')}>← Orders</button>{error.status === 404 || error.status === 403 ? <Empty emoji="🧭" text="We could not find that order on your account." /> : <ErrorBox error={error} onRetry={reload} />}</div>
  if (!o) return null

  const steps = stepsFor(o)
  const cur = o.status === 'cancelled' ? -1 : Math.max(0, steps.indexOf(o.status === 'pending_payment' ? 'placed' : o.status))
  const done = o.status === 'delivered'
  const active = !['delivered', 'cancelled'].includes(o.status)
  const ev = (s) => (o.events || []).find((e) => e.status === s)
  // ETA from the rider's distance, or the quoted ETA
  let eta = null
  if (['assigned', 'picked_up', 'on_the_way'].includes(o.status)) {
    const target = o.status === 'assigned' ? o.pickup : o.dropoff
    const sp = cfg?.modes?.[o.mode]?.speed || 20
    if (pos && target?.lat != null) eta = Math.max(1, Math.round((haversine(pos, target) * (cfg?.pricing?.roadFactor || 1.3) / sp) * 60))
    else if (o.quote?.etaMin) eta = o.quote.etaMin
  }
  const canCancel = ['pending_payment', 'placed', 'accepted', 'ready'].includes(o.status)
  const label = (s) => STATUS[s]?.[lang === 'sw' ? 'sw' : 'label'] || s
  const contact = o.rider || (o.kind === 'service' ? o.provider : null)
  const parentId = o.parentId

  const cancel = async () => {
    if (!window.confirm('Cancel this order?')) return
    setBusy(true); setCErr('')
    try { await api.post(`/orders/${o.id}/cancel`, {}); toast('Order cancelled', 'ok'); refresh().catch(() => {}); reload() } catch (e) { setCErr(e.message) } finally { setBusy(false) }
  }
  const payNow = async () => {
    if (!validPhone(phone)) return setCErr('Enter a valid M-Pesa number.')
    setBusy(true); setCErr('')
    try { const p = await api.post('/payments/mpesa/stk', { orderId: o.id, phone }); setPaying({ id: p.id, amount: p.amount }) } catch (e) { setCErr(e.message) } finally { setBusy(false) }
  }

  return (
    <div className="page wide">
      <button className="back" onClick={() => nav('/orders')}>← Orders</button>
      <div className="row between"><h1 className="h1">{o.categoryName}{o.leg === 'return' ? ' · Return trip' : ''}</h1><span className="muted small">#{o.id}</span></div>
      {parentId && <Link to={`/track/${parentId}`} className="pill-note">Part of laundry order #{parentId} · view</Link>}

      <div className="track-grid">
        <div className="stack">
          {markers.length > 0 && <MapView height={300} center={markers[0]} fitKey={o.id + (pos ? 'p' : 'n') + markers.length} markers={markers} line={[o.pickup, o.dropoff].filter((x) => x?.lat != null)} />}
          <div className={'card eta ' + (o.status === 'cancelled' ? 'bad' : '')} aria-live="polite">
            {done ? <b>🎉 Delivered</b> : o.status === 'cancelled' ? <b>✖ Cancelled{o.cancelReason ? ` · ${o.cancelReason}` : ''}</b> : <><b>{STATUS[o.status]?.emoji} {label(o.status)}</b>{eta && <span>~{eta} min</span>}</>}
          </div>

          {o.status === 'pending_payment' && (
            <div className="card note">
              <b>💳 Payment needed</b>
              <p className="small">Your order starts once {money(o.total)} is paid.{o.payMethod === 'wallet' ? ' Your wallet balance was too low.' : ''}</p>
              <input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="M-Pesa number" aria-label="M-Pesa number" />
              <button className="btn full" onClick={payNow} disabled={busy}>Pay {money(o.total)} with M-Pesa</button>
              {o.payMethod === 'wallet' && <Link className="linkbtn" to="/wallet">Top up wallet</Link>}
            </div>
          )}

          {o.status !== 'cancelled' && (
            <ol className="steps">
              {steps.map((s, i) => (
                <li key={s} className={'step ' + (i < cur || done ? 'done' : i === cur ? 'now' : '')}>
                  <span className="dot" aria-hidden="true">{i <= cur ? STATUS[s].emoji : ''}</span>
                  <span>{label(s)}{ev(s) && <small className="muted"> · {new Date(ev(s).at).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}</small>}</span>
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="stack">
          {o.laundry && o.leg === 'out' && done && <LaundryCard o={o} reload={reload} />}

          {contact && (
            <div className="card row between">
              <div className="row gap10"><Avatar emoji={cfg?.modes?.[o.mode]?.emoji || '🏍️'} /><div><b>{contact.name}</b><div className="muted small">{o.rider ? [o.rider.vehicle?.makeModel, o.rider.vehicle?.plate].filter(Boolean).join(' · ') || (lang === 'sw' ? MODE_SW[o.mode] : cfg?.modes?.[o.mode]?.label) : 'Service provider'}{o.rider?.rating ? ` · ${Number(o.rider.rating).toFixed(1)}★` : ''}</div></div></div>
              <div className="row gap8">
                {contact.phone && <a className="icon-btn" href={`tel:+${contact.phone}`} aria-label="Call">📞</a>}
                {contact.phone && <a className="icon-btn" href={waLink(contact.phone, 'Order ' + o.id)} target="_blank" rel="noreferrer" aria-label="WhatsApp">💬</a>}
              </div>
            </div>
          )}
          {!contact && o.provider && (
            <div className="card row between"><Link to={`/p/${o.provider.id}`} className="row gap10"><Avatar src={o.provider.logoUrl} emoji="🏪" /><div><b>{o.provider.name}</b><div className="muted small">Provider</div></div></Link>
              {o.provider.phone && <a className="icon-btn" href={`tel:+${o.provider.phone}`} aria-label="Call provider">📞</a>}</div>
          )}

          {active && o.status !== 'pending_payment' && o.handoverCode && (
            <div className="card code"><div className="muted small">Handover code. Give this to the {o.kind === 'service' ? 'provider' : 'runner'} only when {o.laundry && o.leg === 'out' ? 'they collect your clothes' : 'you receive your order'}.</div>
              <div className="pin" aria-label={`Code ${o.handoverCode}`}>{o.handoverCode.split('').map((d, i) => <b key={i}>{d}</b>)}</div></div>
          )}

          <div className="card small">
            {o.shop?.name && o.shop.name !== o.pickup?.name && o.shop.name !== o.dropoff?.name && <div className="row between"><span className="muted">Place</span><b className="right">{o.shop.name}{o.shop.custom ? ' (your choice)' : ''}</b></div>}
            <div className="row between"><span className="muted">From</span><b className="right">{o.pickup?.name}{o.pickup?.landmark ? ` · ${o.pickup.landmark}` : ''}</b></div>
            <div className="row between"><span className="muted">To</span><b className="right">{o.dropoff?.name}{o.dropoff?.landmark ? ` · ${o.dropoff.landmark}` : ''}</b></div>
            {o.when && <div className="row between"><span className="muted">When</span><b>{o.when.day === 'asap' ? 'ASAP' : `${o.when.day === 'today' ? 'Today' : 'Tomorrow'}${o.when.slot ? ', ' + o.when.slot : ''}`}</b></div>}
            <div className="row between"><span className="muted">Paid by</span><b>{{ mpesa: 'M-Pesa', wallet: 'Wallet', cash: 'Cash' }[o.payMethod]} · {o.payStatus}</b></div>
            <div className="row between"><span className="muted">Total</span><b>{money(o.total)}</b></div>
            <div className="row between"><span className="muted">Placed</span><b>{fmtDate(o.createdAt)}</b></div>
          </div>

          {(o.lines?.length > 0 || o.extras?.length > 0) && (
            <div className="card small"><b>Items</b>
              {o.lines.map((l, i) => <div key={i} className="row between"><span>{l.qty} × {l.name}</span><span>{money(l.price * l.qty)}</span></div>)}
              {(o.extras || []).map((e, i) => <div key={i} className="row between"><span>{e.qty} × {e.name} <span className="muted">(extra)</span></span><span>{e.price ? money(e.price * e.qty) : 'TBC'}</span></div>)}
              {o.actualItemsTotal != null && <div className="row between"><span className="muted">Actual spent</span><b>{money(o.actualItemsTotal)}</b></div>}
              {o.receiptUrl && <a className="linkbtn" href={o.receiptUrl} target="_blank" rel="noreferrer">View receipt</a>}
            </div>
          )}
          {o.notes && <div className="card small"><b>Notes</b><div>{o.notes}</div></div>}

          {done && !reviewed && (!o.laundry || o.leg === 'return' || !['pickup', 'at_laundry'].includes(o.laundry.stage)) && <RateCard o={o} onDone={() => setReviewed(true)} />}
          {done && reviewed && <div className="card center"><b>Thanks for rating!</b></div>}
          {(done || o.status === 'cancelled') && o.leg === 'out' && <Link className="btn full" to={`/order/${o.categoryId}${o.provider ? `?provider=${o.provider.id}` : ''}`}>↻ Order again{o.provider ? ` from ${o.provider.name}` : ''}</Link>}
          {canCancel && <button className="btn ghost red-t full" onClick={cancel} disabled={busy}>Cancel order</button>}
          {cErr && <p className="err small" role="alert">{cErr}</p>}
          <Link className="linkbtn center" to={`/me/support?order=${o.id}`}>Need help with this order?</Link>
        </div>
      </div>
      {paying && <PaySheet paymentId={paying.id} amount={paying.amount} phone={phone} onSuccess={() => { setPaying(null); reload(); refresh().catch(() => {}) }} onClose={() => { setPaying(null); reload() }} onRetry={() => { setPaying(null); payNow() }} />}
    </div>
  )
}
