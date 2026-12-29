import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useStore } from '../lib/store'
import { useAuth, useConfig } from '../auth/AuthProvider'
import { useApi, useSocketEvent, useSocketRoom } from '../api/hooks'
import { DirectPayCard, MoneyBreakdown } from '../components/MoneyFlow'
import { api } from '../api/client'
import { STATUS, stepsFor } from '../lib/copy'
import { haversine, money, fmtDate, waLink } from '../lib/geo'
import { validPhone } from '../lib/geo'
import { MODE_SW } from '../config/app'
import MapPanel from '../components/MapPanel'
import Celebrate from '../components/Celebrate'
import { useRoute, nextSpeed } from '../lib/route'
import PaySheet from '../components/PaySheet'
import LocPick, { toPlace } from '../components/LocPick'
import AlertPick from '../components/AlertPick'
import Urgency from '../components/Urgency'
import { windowLabel } from '../lib/urgency'
import { STOP_KINDS } from './MultiOrder'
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
  const lastPing = useRef(null)
  const [spd, setSpd] = useState(null) // smoothed km/h from successive pings
  const defKmh = cfg?.speeds?.kmh?.[o?.mode] || cfg?.modes?.[o?.mode]?.speed || 20
  useSocketEvent('rider:pos', (p) => {
    if (p.orderId !== ID) return
    const ping = { lat: p.lat, lng: p.lng, heading: p.heading, at: Date.now() }
    setSpd((prev) => nextSpeed(prev, ping, lastPing.current, defKmh))
    lastPing.current = ping
    setPos(ping)
  })
  const [near, setNear] = useState(null)
  useSocketEvent('rider:near', (p) => {
    if (p.orderId !== ID) return
    setNear(p.meters)
    navigator.vibrate?.([300, 120, 300, 120, 300])
    try { if (document.visibilityState !== 'visible' && Notification.permission === 'granted') navigator.serviceWorker?.ready.then((r) => r.showNotification('Your rider is nearby', { body: `About ${p.meters} m away. Have your code ready.`, icon: '/icon-192.png', tag: 'near-' + ID })) } catch { /* not supported */ }
  })
  const [sp, setSp] = useSearchParams()
  const justPlaced = sp.get('new') === '1'
  useEffect(() => { if (justPlaced) { const t = setTimeout(() => setSp({}, { replace: true }), 3600); return () => clearTimeout(t) } }, [justPlaced]) // eslint-disable-line
  const { data: stations } = useApi('/stations')
  const { data: addrs } = useApi('/me/addresses', undefined, { skip: !user })
  useEffect(() => { if (o?.rider?.position) setPos((p) => p || o.rider.position) }, [o?.rider?.position?.lat, o?.rider?.position?.lng]) // eslint-disable-line
  useEffect(() => { setReviewed(wasReviewed(id)) }, [id])
  // light fallback poll in case the socket is down
  useEffect(() => { const iv = setInterval(() => { if (document.visibilityState === 'visible') reload() }, 20000); return () => clearInterval(iv) }, [id]) // eslint-disable-line

  const live = !!pos && !!o && ['assigned', 'picked_up', 'on_the_way'].includes(o.status)
  const mode = o?.mode || 'boda'
  const toShop = !!o && o.status === 'assigned' && o.kind !== 'service' && o.pickup?.lat != null
  const nextStop = o?.stops?.find((x) => !x.doneAt)
  const rtA = useRoute(live && (toShop || nextStop) ? pos : null, nextStop || o?.pickup, mode, { follow: true })      // rider -> shop / next stop
  const goingHome = live && !toShop
  const later = o?.stops ? o.stops.filter((x) => !x.doneAt) : []
  const rtB = useRoute(goingHome ? pos : o?.pickup?.lat != null ? o.pickup : null, o?.dropoff, mode, { follow: goingHome }) // (rider|shop) -> you
  const shownRoutes = useMemo(() => {
    const r = []
    if (rtA.points && (toShop || nextStop)) r.push({ id: 'to-shop', points: rtA.points, color: '#F5A524', weight: 5 })
    if (later.length > 1) r.push({ id: 'stops', points: later.map((x) => [x.lat, x.lng]), color: '#0B6B4B', weight: 3 })
    else if (rtB.points) r.push({ id: 'to-you', points: rtB.points, color: '#0B6B4B', weight: 5 })
    return r
  }, [rtA.points, rtB.points, toShop, later.length])
  const extra = useMemo(() => {
    if (!o) return []
    const m = []
    if (o.stops) o.stops.forEach((x, i) => m.push({ id: 'stop' + i, lat: x.lat, lng: x.lng, emoji: x.doneAt ? '✅' : STOP_KINDS[x.kind]?.emoji || '📍', label: `${i + 1}. ${x.name}`, info: { title: x.name, sub: `Stop ${i + 1}`, lines: [x.landmark].filter(Boolean) } }))
    else if (o.pickup?.lat != null) m.push({ id: 'pickup', lat: o.pickup.lat, lng: o.pickup.lng, emoji: '🅰️', label: o.pickup.name, info: { title: o.pickup.name || 'Pickup', sub: 'Pickup point', lines: [o.pickup.landmark].filter(Boolean) } })
    if (!o.stops && o.dropoff?.lat != null) m.push({ id: 'dropoff', lat: o.dropoff.lat, lng: o.dropoff.lng, emoji: '🏠', label: o.dropoff.name, info: { title: o.dropoff.name || 'Delivery', sub: 'Delivery address', lines: [o.dropoff.landmark].filter(Boolean) } })
    if (live) m.push({ id: 'rider', lat: pos.lat, lng: pos.lng, emoji: cfg?.modes?.[o.mode]?.emoji || '🏍️', label: o.rider?.name || 'Rider', cls: 'runner', smooth: true, info: { title: o.rider?.name || 'Your rider', sub: 'Live position', lines: spd ? [`Moving at about ${Math.round(spd)} km/h`] : [] } })
    return m
  }, [o, pos, cfg, live, spd])
  const layers = useMemo(() => [
    { key: 'route', label: 'Order route', emoji: '🛣️', markers: [], routes: shownRoutes },
    { key: 'stations', label: 'Shughuli Points', emoji: '🏪', markers: (stations || []).map((s) => ({ id: 'st' + s.id, lat: s.lat, lng: s.lng, emoji: '🏪', label: s.name, fit: false, info: { title: s.name, sub: 'Shughuli Point', lines: [s.address, s.hours].filter(Boolean) } })), on: false },
    { key: 'addrs', label: 'My addresses', emoji: '🏠', on: false, markers: (addrs || []).map((a) => ({ id: 'ad' + a.id, lat: a.lat, lng: a.lng, emoji: a.kind === 'work' ? '💼' : '🏠', label: a.label, fit: false, info: { title: a.label, sub: [a.building, a.unit && `Unit ${a.unit}`].filter(Boolean).join(' · '), lines: [a.landmark] .filter(Boolean) } })) },
  ], [shownRoutes, stations, addrs])

  if (loading && !o) return <div className="page"><Skeleton h={300} /><Skeleton h={80} n={3} /></div>
  if (error && !o) return <div className="page"><button className="back" onClick={() => nav('/orders')}>← Orders</button>{error.status === 404 || error.status === 403 ? <Empty emoji="🧭" text="We could not find that order on your account." /> : <ErrorBox error={error} onRetry={reload} />}</div>
  if (!o) return null

  const steps = stepsFor(o)
  const cur = o.status === 'cancelled' ? -1 : Math.max(0, steps.indexOf(o.status === 'pending_payment' ? 'placed' : o.status))
  const done = o.status === 'delivered'
  const active = !['delivered', 'cancelled'].includes(o.status)
  const ev = (s) => (o.events || []).find((e) => e.status === s)
  // two-phase ETA: rider -> shop, then shop -> you. Live speed is smoothed from pings and bounded to 0.4x..1.6x of the mode default.
  const v = Math.min(defKmh * 1.6, Math.max(defKmh * 0.4, spd || defKmh))
  const dwellShop = cfg?.speeds?.dwellShopMin ?? 6, dwellHand = cfg?.speeds?.dwellHandoverMin ?? 3
  const mins = (km) => Math.max(1, Math.round((km / v) * 60))
  const phases = []
  const kmA = rtA.route?.km, kmB = rtB.route?.km
  if (o.stops && live) {
    phases.push({ k: 'next', label: `Rider → ${nextStop?.name || 'you'}`, min: kmA != null ? mins(kmA) : null, state: kmA != null && kmA < 0.2 ? 'There now' : null })
  } else if (live || ['placed', 'accepted', 'ready'].includes(o.status)) {
    if (o.kind === 'service') {
      phases.push({ k: 'you', label: 'Provider → you', min: kmB != null ? mins(kmB) : o.quote?.expectedMinutes || o.quote?.etaMin, state: kmB != null && kmB < 0.25 ? 'Arriving now' : null })
    } else if (toShop) {
      phases.push({ k: 'shop', label: 'Rider → shop / pickup', min: kmA != null ? mins(kmA) : null, state: kmA != null && kmA < 0.2 ? 'At the pickup' : kmA != null && kmA < 0.6 ? 'Arriving at the shop' : null })
      phases.push({ k: 'you', label: 'Shop → you', min: kmB != null ? mins(kmB) + dwellShop + dwellHand : null, state: null })
    } else if (goingHome) {
      phases.push({ k: 'you', label: 'Shop → you', min: kmB != null ? mins(kmB) + (kmB < 0.25 ? 0 : dwellHand) : null, state: kmB != null && kmB < 0.15 ? 'Rider is at your door' : kmB != null && kmB < 0.5 ? 'Arriving now' : null })
    }
  }
  const eta = phases.length ? phases.reduce((a, p) => a + (p.min || 0), 0) || null : o.quote?.expectedMinutes || o.quote?.etaMin || null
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
          {justPlaced && <Celebrate title={o.payStatus === 'paid' ? 'Order placed and paid!' : 'Order placed!'} sub="We are finding the best runner for you." />}
          {extra.length > 0 && <MapPanel height={320} center={extra[0]} fitKey={o.id + (live ? 'p' : 'n') + shownRoutes.length + extra.length} layers={layers} extraMarkers={extra} legendRoutes={shownRoutes.length ? <>{toShop && <span><i className="legend-line amber" />Rider → shop</span>}<span><i className="legend-line" />{toShop ? 'Shop' : 'Rider'} → you</span></> : null} />}
          <div className={'card eta ' + (o.status === 'cancelled' ? 'bad' : '')} aria-live="polite">
            {done ? <b>🎉 Delivered</b> : o.status === 'cancelled' ? <b>✖ Cancelled{o.cancelReason ? ` · ${o.cancelReason}` : ''}</b> : <><b>{STATUS[o.status]?.emoji} {label(o.status)}</b>{eta && <span>~{eta} min</span>}</>}
          </div>
          {near != null && active && <div className="near-banner" role="alert">🏍️ Your rider is about {near} m away. Have your handover code ready.</div>}
          {active && <Urgency order={o} />}
          {phases.length > 0 && !done && (
            <div className="card phases" data-testid="eta-phases" aria-live="polite">
              {phases.map((p) => (
                <div key={p.k} className="phase"><span className="muted small">{p.label}</span><b>{p.state || (p.min != null ? `~${p.min} min` : 'calculating…')}</b></div>
              ))}
              {rtB.route?.approximate && <div className="muted small">Estimated from straight-line distance.</div>}
            </div>
          )}

          {o.status === 'pending_payment' && (
            <div className="card note">
              <b>💳 Payment needed</b>
              <p className="small">Your order starts once {money(o.total)} is paid.{o.payMethod === 'wallet' ? ' Your wallet balance was too low.' : ''}</p>
              <input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="M-Pesa number" aria-label="M-Pesa number" />
              <button className="btn full" onClick={payNow} disabled={busy}>Pay {money(o.total)} with M-Pesa</button>
              {o.payMethod === 'wallet' && <Link className="linkbtn" to="/wallet">Top up wallet</Link>}
            </div>
          )}

          {o.stops && (
            <div className="card" data-testid="stop-progress"><b>Stops</b>
              <ol className="stoplist">{o.stops.map((x, i) => (
                <li key={i} className={x.doneAt ? 'done' : ''}><span className="stopnum">{x.doneAt ? '✓' : i + 1}</span><span>{STOP_KINDS[x.kind]?.emoji} <b>{x.name}</b><small>{x.landmark}{x.spent ? ` · paid ${money(x.spent)}` : ''}</small></span></li>
              ))}</ol>
            </div>
          )}
          {active && o.kind !== 'service' && <AlertPick order={o} />}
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

          {o.paymentMode === 'direct' && o.directPay && !['cancelled', 'delivered'].includes(o.status) && <DirectPayCard shopName={o.provider?.name} methods={o.directPay.methods} amount={o.directPay.amount} order={o} onPaid={() => reload()} />}
          {o.paymentMode === 'platform' && o.quote?.budget > 0 && !o.laundry && <MoneyBreakdown q={{ ...o.quote, total: o.total }} custom={!o.provider} shopName={o.provider?.name} />}
          {o.paymentMode === 'direct' && <MoneyBreakdown q={{ ...o.quote, total: o.total + o.directItems }} direct itemsAmount={o.directItems} shopName={o.provider?.name} />}
          {active && o.status !== 'pending_payment' && o.handoverCode && (
            <div className="card code"><div className="muted small">Handover code. Give this to the {o.kind === 'service' ? 'provider' : 'runner'} only when {o.laundry && o.leg === 'out' ? 'they collect your clothes' : 'you receive your order'}.</div>
              <div className="pin" aria-label={`Code ${o.handoverCode}`}>{o.handoverCode.split('').map((d, i) => <b key={i}>{d}</b>)}</div></div>
          )}

          <div className="card small">
            {o.shop?.name && o.shop.name !== o.pickup?.name && o.shop.name !== o.dropoff?.name && <div className="row between"><span className="muted">Place</span><b className="right">{o.shop.name}{o.shop.custom ? ' (your choice)' : ''}</b></div>}
            <div className="row between"><span className="muted">From</span><b className="right">{o.pickup?.name}{o.pickup?.landmark ? ` · ${o.pickup.landmark}` : ''}</b></div>
            <div className="row between"><span className="muted">To</span><b className="right">{o.dropoff?.name}{o.dropoff?.landmark ? ` · ${o.dropoff.landmark}` : ''}</b></div>
            {o.when && <div className="row between"><span className="muted">When</span><b className="right">{windowLabel(o.when)}</b></div>}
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
