// One rider, many errands: collect a parcel, shop, pass by somewhere else, then finish where the client is.
import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import { useAuth, useConfig } from '../auth/AuthProvider'
import { api } from '../api/client'
import { money, validPhone } from '../lib/geo'
import { useDebounced } from '../lib/hooks'
import { useRoute } from '../lib/route'
import { markFields } from '../lib/validate'
import MapView from '../components/MapView'
import PaySheet from '../components/PaySheet'
import LocPick, { areaLoc, composeLandmark } from '../components/LocPick'
import WhenPick, { whenBody, whenError, whenLabel } from '../components/WhenPick'
import RiderNear from '../components/RiderNear'

export const STOP_KINDS = {
  collect: { emoji: '📦', label: 'Collect', hint: 'Pick up a parcel, keys or documents', name: 'What are we collecting?', ph: 'e.g. Parcel from the Easy Coach office' },
  buy: { emoji: '🛒', label: 'Buy', hint: 'Shop for items with your budget', name: 'What should we buy?', ph: 'e.g. 2kg sugar, unga, cooking oil' },
  task: { emoji: '✅', label: 'Do something', hint: 'Pass by, pay, queue, drop a message', name: 'What should the rider do?', ph: 'e.g. Pay the water bill at Naka' },
  deliver: { emoji: '🏁', label: 'Deliver', hint: 'Hand over', name: 'Who receives it?', ph: 'e.g. Me, at the office' },
}
let n = 0
const stop = (kind, loc) => ({ key: ++n, kind, name: '', loc, instructions: '', budget: '', contactName: '', contactPhone: '' })

export default function MultiOrder({ cat }) {
  const nav = useNavigate()
  const { user, refresh } = useAuth()
  const cfg = useConfig()
  const { here, catalog, toast } = useStore()
  const me = useMemo(() => (here.source === 'gps' ? { key: 'gps', name: 'My location', lat: here.lat, lng: here.lng, landmark: '' } : areaLoc(catalog.areas.find((a) => a.name === here.name) || catalog.areas[0])), []) // eslint-disable-line
  const [stops, setStops] = useState(() => [stop('collect', areaLoc(catalog.areas[0])), stop('buy', areaLoc(catalog.areas[0])), { ...stop('deliver', me), name: 'Deliver to me' }])
  const [when, setWhen] = useState({ day: 'asap' })
  const [rideNotes, setRideNotes] = useState('')
  const [method, setMethod] = useState('mpesa')
  const [phone, setPhone] = useState(user?.phone ? '0' + String(user.phone).replace(/^254/, '') : '')
  const [quote, setQuote] = useState(null)
  const [qErr, setQErr] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [pay, setPay] = useState(null)

  const set = (key, patch) => setStops((s) => s.map((x) => (x.key === key ? { ...x, ...patch } : x)))
  const move = (i, d) => setStops((s) => { const a = [...s]; [a[i], a[i + d]] = [a[i + d], a[i]]; return a })
  const add = (kind) => setStops((s) => [...s.slice(0, -1), stop(kind, s[s.length - 2]?.loc || me), s[s.length - 1]])

  const budget = stops.reduce((a, x) => a + (x.kind === 'buy' || x.kind === 'task' ? Number(x.budget) || 0 : 0), 0)
  const pts = stops.map((x) => ({ lat: +x.loc.lat.toFixed(4), lng: +x.loc.lng.toFixed(4) }))
  const qKey = useDebounced(JSON.stringify({ pts, budget, when: whenError(when, cfg) ? null : whenBody(when) }), 350)
  useEffect(() => {
    const k = JSON.parse(qKey)
    let off = false
    api.post('/quote', { catId: cat.id, mode: 'auto', stops: k.pts, to: k.pts[k.pts.length - 1], from: k.pts[0], itemsTotal: k.budget, ...(k.when ? { when: k.when } : {}) })
      .then((q) => { if (!off) { setQuote(q); setQErr('') } }, (e) => { if (!off) { setQuote(null); setQErr(e.message) } })
    return () => { off = true }
  }, [qKey, cat.id])
  const first = stops[0].loc, last = stops[stops.length - 1].loc
  const route = useRoute(first, last, quote?.mode || 'boda')
  const methods = [['mpesa', 'M-Pesa'], ...(cfg?.flags?.walletEnabled !== false ? [['wallet', `Wallet (${money(user.walletBalance)})`]] : []), ...(cfg?.flags?.cashOnDelivery !== false ? [['cash', 'Cash']] : [])]

  const submit = async () => {
    setError('')
    let bad = false
    for (const x of stops) {
      const el = document.querySelector(`[data-stop="${x.key}"] input[name=name]`)
      if (x.name.trim().length < 2) { bad = true; el && (el.classList.add('invalid', 'shake')) }
      if (x.kind === 'buy' && !(Number(x.budget) > 0)) { bad = true; document.querySelector(`[data-stop="${x.key}"] input[name=budget]`)?.classList.add('invalid', 'shake') }
    }
    if (bad) { document.querySelector('.invalid')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); return setError('Fill in the boxes marked red.') }
    if (whenError(when, cfg)) return setError(whenError(when, cfg))
    if (!quote) return setError(qErr || 'Still working out the price, try again in a moment.')
    if (method === 'mpesa' && !validPhone(phone)) return markFields({ phone: 'Enter a valid number' }), setError('Enter a valid M-Pesa number.')
    if (method === 'wallet' && user.walletBalance < quote.total) return setError('Wallet balance is too low. Top up or choose M-Pesa.')
    setBusy(true)
    try {
      const body = {
        catId: cat.id, mode: quote.mode, payMethod: method, when: whenBody(when), rideNotes: rideNotes.trim() || undefined,
        dropoff: { name: last.name, lat: last.lat, lng: last.lng },
        stops: stops.map((x) => ({
          kind: x.kind, name: x.name.trim(), lat: x.loc.lat, lng: x.loc.lng, ...(x.loc.areaId ? { areaId: x.loc.areaId } : {}),
          landmark: [x.loc.name, composeLandmark(x.loc)].filter(Boolean).join(' · ').slice(0, 200),
          instructions: x.instructions.trim() || undefined, budget: x.kind === 'buy' || x.kind === 'task' ? Number(x.budget) || 0 : 0,
          contactName: x.contactName.trim() || undefined, contactPhone: x.contactPhone.trim() || undefined,
        })),
        ...(method === 'mpesa' ? { phone } : {}),
      }
      const o = await api.post('/orders', body)
      if (o.paymentError) toast(o.paymentError, 'err')
      if (method === 'wallet') refresh().catch(() => {})
      if (method === 'mpesa' && o.payment) setPay({ orderId: o.id, paymentId: o.payment.id, amount: o.total })
      else nav(`/track/${o.id}?new=1`, { replace: true })
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  return (
    <div className="page wide">
      <button className="back" onClick={() => nav(-1)}>← Back</button>
      <h1 className="h1">{cat.emoji} {cat.name}</h1>
      <p className="muted">One rider does it all, in the order you set. You pay one delivery fee and track every stop.</p>

      {stops.map((x, i) => {
        const k = STOP_KINDS[x.kind]
        const isLast = i === stops.length - 1
        return (
          <section key={x.key} className="card stopcard" data-stop={x.key} data-testid="stop-card">
            <div className="row between">
              <b><span className="stopnum">{i + 1}</span> {k.emoji} {isLast ? 'Finish here' : k.label}</b>
              {!isLast && (
                <span className="row gap6">
                  {i > 0 && <button type="button" className="x" onClick={() => move(i, -1)} aria-label="Move up">↑</button>}
                  {i < stops.length - 2 && <button type="button" className="x" onClick={() => move(i, 1)} aria-label="Move down">↓</button>}
                  {stops.length > 2 && <button type="button" className="x" onClick={() => setStops(stops.filter((s) => s.key !== x.key))} aria-label="Remove stop">✕</button>}
                </span>
              )}
            </div>
            <div className="field"><label>{k.name}</label><input name="name" value={x.name} onChange={(e) => { e.target.classList.remove('invalid'); set(x.key, { name: e.target.value }) }} placeholder={k.ph} /></div>
            <LocPick label={isLast ? 'Deliver to' : `Stop ${i + 1} place`} value={x.loc} onChange={(loc) => set(x.key, { loc })} />
            {(x.kind === 'buy' || x.kind === 'task') && (
              <div className="field"><label>{x.kind === 'buy' ? 'Budget for the goods (KES)' : 'Money to pay there, if any (KES)'}</label>
                <input name="budget" type="number" inputMode="numeric" min="0" value={x.budget} onChange={(e) => { e.target.classList.remove('invalid'); set(x.key, { budget: e.target.value }) }} placeholder="0" /></div>
            )}
            {(x.kind === 'collect' || x.kind === 'deliver') && (
              <div className="xrow2"><input value={x.contactName} onChange={(e) => set(x.key, { contactName: e.target.value })} placeholder="Contact name" aria-label="Contact name" /><input inputMode="tel" value={x.contactPhone} onChange={(e) => set(x.key, { contactPhone: e.target.value })} placeholder="Their phone" aria-label="Contact phone" /></div>
            )}
            <textarea rows={2} value={x.instructions} onChange={(e) => set(x.key, { instructions: e.target.value })} placeholder="Instructions for this stop (optional)" aria-label="Instructions" />
          </section>
        )
      })}

      {stops.length < 6 && (
        <div className="quick">{['collect', 'buy', 'task'].map((k) => <button type="button" key={k} className="btn ghost sm" onClick={() => add(k)}>+ {STOP_KINDS[k].emoji} {STOP_KINDS[k].label}</button>)}</div>
      )}

      <MapView height={230} center={first} fitKey={JSON.stringify(pts)} markers={stops.map((x, i) => ({ id: x.key, lat: x.loc.lat, lng: x.loc.lng, emoji: STOP_KINDS[x.kind].emoji, label: `${i + 1}. ${x.name || STOP_KINDS[x.kind].label}` }))} line={stops.map((x) => x.loc)} />
      <WhenPick value={when} onChange={setWhen} cfg={cfg} />
      <RiderNear riders={quote?.riders} when={when} />
      <div className="field"><label>Anything the rider should know about the whole trip?</label><input value={rideNotes} onChange={(e) => setRideNotes(e.target.value)} placeholder="Call me before buying, fragile parcel…" /></div>

      <div className="card receipt" aria-live="polite">
        {qErr && <div className="err-box">{qErr}</div>}
        {quote && (
          <>
            <div className="row between"><span>Delivery ({quote.km} km, {stops.length} stops)</span><b>{money(quote.delivery)}</b></div>
            {quote.breakdown?.extraStops > 0 && <div className="row between small muted"><span>includes extra stops</span><span>{money(quote.breakdown.extraStops)}</span></div>}
            {quote.budget > 0 && <div className="row between"><span>Money for goods and payments (held)</span><b>{money(quote.budget)}</b></div>}
            <div className="row between"><span>Service fee</span><b>{money(quote.fee)}</b></div>
            {quote.night > 0 && <div className="row between"><span>Night surcharge</span><b>{money(quote.night)}</b></div>}
            <hr /><div className="row between big"><span>Total</span><b>{money(quote.total)}</b></div>
            <div className="small muted">{whenLabel(when)} · about {quote.expectedMinutes} min riding. Unused money is refunded to your wallet.</div>
          </>
        )}
      </div>
      <div className="field"><label>Pay with</label><div className="seg full">{methods.map(([k, l]) => <button type="button" key={k} className={method === k ? 'on' : ''} onClick={() => setMethod(k)}>{l}</button>)}</div></div>
      {method === 'mpesa' && <div className="field"><label htmlFor="mph">M-Pesa number</label><input id="mph" name="phone" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" /></div>}
      {method === 'cash' && <div className="pill-note">💵 Pay the rider cash at the end. {budget > 0 && `The rider fronts up to ${money(budget)} for your shopping.`}</div>}
      {error && <p className="err" role="alert">{error}</p>}
      <button className="btn full lg" onClick={submit} disabled={busy}>{busy ? 'Placing…' : `Send the rider${quote ? ' · ' + money(quote.total) : ''}`}</button>
      {pay && <PaySheet paymentId={pay.paymentId} amount={pay.amount} phone={phone} onSuccess={() => { refresh().catch(() => {}); nav(`/track/${pay.orderId}?new=1`, { replace: true }) }} onRetry={async () => { try { const p = await api.post('/payments/mpesa/stk', { orderId: pay.orderId, phone }); setPay({ ...pay, paymentId: p.id }) } catch (e) { toast(e.message, 'err') } }} onClose={() => nav(`/track/${pay.orderId}`, { replace: true })} />}
    </div>
  )
}
