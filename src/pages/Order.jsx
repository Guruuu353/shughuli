import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useStore } from '../lib/store'
import { useAuth, useConfig } from '../auth/AuthProvider'
import { useApi } from '../api/hooks'
import { api } from '../api/client'
import { copyFor, STEP_NAMES } from '../lib/copy'
import { MODE_SW } from '../config/app'
import { haversine, modesFor, money, validPhone } from '../lib/geo'
import { useDebounced } from '../lib/hooks'
import MapView from '../components/MapView'
import PlaceSheet from '../components/PlaceSheet'
import { useRoute } from '../lib/route'
import PaySheet from '../components/PaySheet'
import { DirectPayCard, MoneyBreakdown, useProviderPay } from '../components/MoneyFlow'
import LocPick, { areaLoc, toPlace } from '../components/LocPick'
import WhenPick, { whenBody, whenError, whenLabel } from '../components/WhenPick'
import RiderNear from '../components/RiderNear'
import { markField, markFields } from '../lib/validate'
import MultiOrder from './MultiOrder'
import { Avatar, ErrorBox, Skeleton, Stars } from '../components/ui'
import { KIND_EMOJI } from '../components/PlaceSheet'

const HEAVY = new Set(['building', 'farminputs', 'produce', 'moving', 'hardware', 'gaswater'])
const LIGHT_MODES = ['foot', 'bicycle', 'boda', 'tuktuk']
const HEAVY_MODES = ['boda', 'tuktuk', 'mkokoteni', 'pickup', 'canter']
const ROUTE_COLOR = '#0B6B4B'

export default function Order() {
  const { catId } = useParams()
  const { catalog } = useStore()
  if (catalog.error) return <div className="page"><ErrorBox error={catalog.error} /></div>
  if (!catalog.categories) return <div className="page"><Skeleton h={60} n={4} /></div>
  const cat = catalog.categories.find((c) => c.id === catId)
  if (!cat) return <div className="page"><ErrorBox error={{ message: 'We could not find that errand type.' }} /></div>
  if (cat.flowType === 'multi') return <MultiOrder key={cat.id} cat={cat} />
  return <Wizard key={cat.id} cat={cat} />
}

function Qty({ n, onChange, label }) {
  return (
    <div className="qty">
      <button type="button" onClick={() => onChange(Math.max(0, n - 1))} disabled={n === 0} aria-label={`Less ${label}`}>−</button>
      <b aria-live="polite">{n}</b>
      <button type="button" onClick={() => onChange(n + 1)} aria-label={`More ${label}`}>+</button>
    </div>
  )
}

function Stepper({ names, step, onJump }) {
  return (
    <ol className="stepper">
      {names.map((n, i) => (
        <li key={n} className={i < step ? 'done' : i === step ? 'now' : ''}>
          <button type="button" disabled={i >= step} onClick={() => onJump(i)} aria-current={i === step ? 'step' : undefined}>
            <span className="num">{i < step ? '✓' : i + 1}</span><span className="nm">{n}</span>
          </button>
        </li>
      ))}
    </ol>
  )
}

// server-authoritative price; null params = no quote
function useQuote(params) {
  const [state, setState] = useState({ q: null, loading: false, error: null })
  const key = JSON.stringify(params)
  const d = useDebounced(key, 250)
  useEffect(() => {
    if (!params) return setState({ q: null, loading: false, error: null })
    let off = false
    setState((s) => ({ ...s, loading: true, error: null }))
    api.post('/quote', JSON.parse(d)).then((q) => { if (!off) setState({ q, loading: false, error: null }) }, (error) => { if (!off) setState({ q: null, loading: false, error }) })
    return () => { off = true }
  }, [d]) // eslint-disable-line
  return state
}

/* ---------- step 1: place ---------- */
function PlaceStep({ cat, cp, shop, setShop, me }) {
  const { here, catalog, favs, toggleFav } = useStore()
  const [q, setQ] = useState('')
  const dq = useDebounced(q.trim(), 300)
  const [customName, setCustomName] = useState('')
  const [customArea, setCustomArea] = useState(catalog.areas?.[0]?.id || 'cbd')
  const [loadingId, setLoadingId] = useState(null)
  const [sheet, setSheet] = useState(false)
  const dName = useDebounced(customName.trim(), 250)
  const suggRes = useApi('/places/search', { q: dName, kind: 'shop,market,building,landmark,hospital,school,estate', limit: 8 }, { skip: dName.length < 2, deps: [dName] })
  const sugg = dName.length >= 2 ? suggRes.data?.items || [] : []
  const useSuggested = (p) => { setCustomName(p.name); setShop({ kind: 'custom', name: p.name, lat: p.lat, lng: p.lng, areaId: p.areaId || customArea, placeId: p.id, approximate: p.approximate }) }
  const hasProviders = cat.providerTypes?.length > 0
  const { data, loading, error, reload } = useApi('/providers', { cat: cat.id, q: dq, sort: 'near', limit: 50, lat: me.lat, lng: me.lng }, { skip: !hasProviders, deps: [me.lat, me.lng] })
  const rows = data || []
  const favRows = rows.filter((p) => favs.includes(p.id))
  const rest = rows.filter((p) => !favs.includes(p.id))
  const pick = async (p) => {
    if (!p.acceptingOrders) return
    setLoadingId(p.id)
    try { const full = await api.get(`/providers/${p.id}`); setShop({ kind: 'provider', id: p.id, name: p.businessName, lat: p.lat, lng: p.lng, areaId: p.areaId, full }) } catch { setShop({ kind: 'provider', id: p.id, name: p.businessName, lat: p.lat, lng: p.lng, areaId: p.areaId, full: null }) } finally { setLoadingId(null) }
  }
  const useCustom = () => { const a = catalog.areas.find((x) => x.id === customArea); setShop({ kind: 'custom', name: customName.trim(), lat: a.lat, lng: a.lng, areaId: a.id }) }
  const Card = ({ p }) => (
    <div className={'card shopc ' + (shop?.id === p.id ? 'selected' : '') + (!p.acceptingOrders ? ' off' : '')} onClick={() => pick(p)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && pick(p)} aria-pressed={shop?.id === p.id}>
      <Avatar src={p.logoUrl} emoji={cat.emoji} />
      <div className="grow">
        <b>{p.businessName} {p.verified && <span className="tick">✔</span>}</b>
        <div className="small muted">{p.ratingCount > 0 ? <><Stars value={p.rating} size={12} /> {Number(p.rating).toFixed(1)}</> : 'New'}{p.distanceKm != null && ` · ${Number(p.distanceKm).toFixed(1)} km`}{!p.acceptingOrders && ' · Closed'}</div>
      </div>
      <button type="button" className={'fav ' + (favs.includes(p.id) ? 'on' : '')} onClick={(e) => { e.stopPropagation(); toggleFav(p.id) }} aria-label={favs.includes(p.id) ? 'Remove from my places' : 'Save to my places'}>{favs.includes(p.id) ? '★' : '☆'}</button>
      {shop?.id === p.id && <span className="chosen">✓</span>}
      {loadingId === p.id && <div className="spinner" style={{ width: 20, height: 20 }} />}
    </div>
  )
  return (
    <div className="stack">
      <div><h2 className="h2">{cp.placeTitle}</h2><p className="muted">{cp.placeHint}</p></div>
      {hasProviders && (
        <>
          <div className="search"><span aria-hidden="true">🔎</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name…" aria-label="Search places" /></div>
          <ErrorBox error={error} onRetry={reload} />
          {loading && !data && <Skeleton h={72} n={3} />}
          {favRows.length > 0 && <><div className="small"><b>★ My usual places</b></div><div className="stack">{favRows.map((p) => <Card key={p.id} p={p} />)}</div></>}
          <div className="stack cols">{rest.map((p) => <Card key={p.id} p={p} />)}</div>
          {data && rows.length === 0 && <p className="muted small">No {cp.placeNoun}s listed yet. Type yours below and we will go there.</p>}
        </>
      )}
      <div className={'card custom ' + (shop?.kind === 'custom' ? 'selected' : '')}>
        <b>📍 {hasProviders ? 'Somewhere else?' : `Which ${cp.placeNoun}?`}</b>
        <p className="small muted">Type the name of the {cp.placeNoun}. Known places and branches show up as you type.</p>
        <div className="locrow">
          <input value={customName} onChange={(e) => setCustomName(e.target.value)} placeholder={`Name of the ${cp.placeNoun}`} aria-label={`Name of the ${cp.placeNoun}`} />
          <select value={customArea} onChange={(e) => setCustomArea(e.target.value)} aria-label="Area">{(catalog.areas || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        </div>
        {sugg.length > 0 && <div className="place-list" role="listbox" aria-label="Matching places">{sugg.slice(0, 6).map((p) => (
          <button type="button" key={p.source + p.id} role="option" aria-selected={shop?.placeId === p.id} className={'place-row ' + (shop?.placeId === p.id ? 'on' : '')} onClick={() => useSuggested(p)}>
            <span aria-hidden="true">{KIND_EMOJI[p.source === 'provider' ? 'provider' : p.kind] || '📌'}</span><span className="grow"><b>{p.name}</b><small>{[p.areaName, p.source === 'provider' ? 'Shughuli partner' : '', p.children > 0 ? `${p.children} branches / shops inside` : ''].filter(Boolean).join(' · ')}</small></span></button>))}</div>}
        <div className="row gap8"><button type="button" className="btn ghost sm" disabled={customName.trim().length < 2} onClick={useCustom}>Use this place</button>
          <button type="button" className="btn ghost sm" onClick={() => setSheet(true)}>📍 Find on map / pick branch</button></div>
        {shop?.kind === 'custom' && <span className="small green">✓ {shop.name}{shop.approximate ? ' (approximate spot)' : ''}</span>}
      </div>
      {sheet && <PlaceSheet role="pickup" title={`Which ${cp.placeNoun}?`} onClose={() => setSheet(false)} onDone={(v) => { setSheet(false); setShop({ kind: 'custom', name: v.name, lat: v.lat, lng: v.lng, areaId: v.areaId || customArea, placeId: v.placeId }) }} />}
    </div>
  )
}

function RouteStep({ cp, from, setFrom, to, setTo, km, routePts, approx }) {
  return (
    <div className="stack">
      <div><h2 className="h2">{cp.placeTitle}</h2><p className="muted">{cp.placeHint}</p></div>
      <LocPick label={cp.fromLabel} value={from} onChange={setFrom} />
      <LocPick label={cp.toLabel} value={to} onChange={setTo} />
      <MapView height={200} center={from} fitKey={from.key + to.key + (routePts ? 'r' : '')} markers={[{ id: 'a', lat: from.lat, lng: from.lng, emoji: '🅰️', label: from.name }, { id: 'b', lat: to.lat, lng: to.lng, emoji: '🅱️', label: to.name }]} routes={routePts ? [{ id: 'trip', points: routePts, color: ROUTE_COLOR }] : []} line={routePts ? null : [from, to]} />
      <div className="muted small">{approx ? 'About' : 'Road distance'} {km} km{approx ? ' (estimate)' : ' by road'}.</div>
    </div>
  )
}

/* ---------- step 2: items ---------- */
function ItemsStep({ cat, cp, shop, groups, qty, setQty, ask, setAsk, extras, setExtras, notes, setNotes, subs, setSubs }) {
  const [group, setGroup] = useState('')
  const [q, setQ] = useState('')
  const [x, setX] = useState({ name: '', qty: 1, price: '' })
  const all = groups.flatMap((g) => g.items.map((i) => ({ ...i, group: g.group })))
  const shown = all.filter((i) => (!group || i.group === group) && (!q || i.name.toLowerCase().includes(q.toLowerCase())))
  const names = [...new Set(shown.map((i) => i.group))]
  const addExtra = (name = x.name, price = x.price, n = x.qty) => {
    if (String(name).trim().length < 2) return
    setExtras([...extras, { id: 'x' + Date.now() + extras.length, name: String(name).trim(), qty: Math.max(1, Number(n) || 1), price: Math.max(0, Number(price) || 0) }])
    setX({ name: '', qty: 1, price: '' })
  }
  return (
    <div className="stack">
      <div><h2 className="h2">{cp.itemsTitle}</h2><p className="muted">{cp.itemsHint}</p>
        {shop?.kind === 'provider' && <div className="pill-note">Prices at <b>{shop.name}</b> · confirmed at the shop</div>}</div>
      {all.length > 0 && (
        <>
          <div className="search"><span aria-hidden="true">🔎</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search items…" aria-label="Search items" /></div>
          {groups.length > 1 && <div className="hscroll chips-row"><button type="button" className={'chip ' + (!group ? 'on' : '')} onClick={() => setGroup('')}>All</button>{groups.map((g) => <button type="button" key={g.group} className={'chip ' + (group === g.group ? 'on' : '')} onClick={() => setGroup(g.group)}>{g.group}</button>)}</div>}
          {names.map((g) => (
            <div key={g} className="menu-group"><div className="gh">{g}</div>
              {shown.filter((i) => i.group === g).map((i) => {
                const n = qty[i.id] || 0
                const askp = i.price == null
                return (
                  <div key={i.id} className={'item ' + (n ? 'on' : '')}>
                    <div className="grow"><b>{i.name}</b><div className="small muted">{i.unit}{!askp && ` · ${money(i.price)}`}</div></div>
                    {askp ? (n ? <div className="askbox"><input type="number" inputMode="numeric" min="0" placeholder="KES" value={ask[i.id] ?? ''} onChange={(e) => setAsk({ ...ask, [i.id]: e.target.value })} aria-label={`${i.name} amount`} /><button type="button" className="x" onClick={() => setQty({ ...qty, [i.id]: 0 })} aria-label="Remove">✕</button></div>
                      : <button type="button" className="btn ghost sm" onClick={() => setQty({ ...qty, [i.id]: 1 })}>Add</button>)
                      : <Qty n={n} label={i.name} onChange={(v) => setQty({ ...qty, [i.id]: v })} />}
                  </div>
                )
              })}
            </div>
          ))}
          {shown.length === 0 && <p className="muted small">Nothing matches. Add it below as an extra item.</p>}
        </>
      )}
      <div className="card extra">
        <b>➕ {all.length ? 'Add something that isn’t listed' : 'Add items'}</b>
        <p className="small muted">Name it, set how many, and give your best price guess. The runner pays the real price and refunds any unused money.</p>
        {cp.suggest && <div className="chips">{cp.suggest.map((s) => <button type="button" key={s} className="chip sm" onClick={() => setX({ ...x, name: s })}>{s}</button>)}</div>}
        <div className="xrow">
          <input value={x.name} onChange={(e) => setX({ ...x, name: e.target.value })} placeholder="Item name" aria-label="Extra item name" />
          <input type="number" min="1" value={x.qty} onChange={(e) => setX({ ...x, qty: e.target.value })} aria-label="Quantity" />
          <input type="number" min="0" inputMode="numeric" value={x.price} onChange={(e) => setX({ ...x, price: e.target.value })} placeholder="KES" aria-label="Price each" />
          <button type="button" className="btn sm" onClick={() => addExtra()} disabled={x.name.trim().length < 2}>Add</button>
        </div>
        {extras.map((e) => (
          <div key={e.id} className="row between small extra-line"><span>{e.qty} × {e.name}</span>
            <span><b>{e.price ? money(e.price * e.qty) : 'price TBC'}</b> <button type="button" className="x" onClick={() => setExtras(extras.filter((y) => y.id !== e.id))} aria-label={`Remove ${e.name}`}>✕</button></span></div>
        ))}
      </div>
      {cp.invoice && <InvoiceFields notes={notes} setNotes={setNotes} />}
      <div className="field"><label htmlFor="notes">Notes for the {cat.kind === 'service' ? 'provider' : 'runner'}</label><textarea id="notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={cp.ph} /></div>
      {cp.subs && (
        <div className="field"><label>If something is unavailable</label>
          <div className="seg full">{[['similar', 'Pick similar'], ['skip', 'Skip it'], ['call', 'Call me']].map(([k, l]) => <button type="button" key={k} className={subs === k ? 'on' : ''} onClick={() => setSubs(k)}>{l}</button>)}</div></div>
      )}
    </div>
  )
}

// business errands: the runner asks for an invoice-ready receipt in the company's name (stored as the first line of the notes)
function InvoiceFields({ notes, setNotes }) {
  const m = /^\[Invoice\] Company: (.*?) · KRA PIN: (.*?)(?:\n|$)/.exec(notes) || []
  const [co, setCo] = useState(m[1] || ''), [pin, setPin] = useState(m[2] || '')
  const rest = notes.replace(/^\[Invoice\].*\n?/, '')
  const upd = (c, p) => { setCo(c); setPin(p); setNotes((c || p ? `[Invoice] Company: ${c} · KRA PIN: ${p}\n` : '') + rest) }
  return (
    <div className="card extra"><b>🧾 Invoice-ready receipt</b>
      <p className="small muted">We ask the shop or office to issue the receipt in your company’s name. Photos are attached to the order.</p>
      <div className="xrow2"><input value={co} onChange={(e) => upd(e.target.value, pin)} placeholder="Company name" aria-label="Company name on receipt" /><input value={pin} onChange={(e) => upd(co, e.target.value.toUpperCase())} placeholder="KRA PIN" aria-label="KRA PIN" /></div>
    </div>
  )
}

/* ---------- step 3 ---------- */
function DeliveryStep(p) {
  const { cp, flow, shop, me, setMe, km, tooFar, maxRange, allowed, mode, setModeSel, when, setWhen, rush, setRush, rideNotes, setRideNotes, cfg, lang } = p
  const isService = flow === 'at-me'
  return (
    <div className="stack">
      <h2 className="h2">{cp.laundry ? 'Pickup & return' : isService ? 'Where & when' : flow === 'route' ? 'Vehicle & timing' : 'Delivery'}</h2>
      {flow !== 'route' && <LocPick label={cp.meLabel} value={me} onChange={setMe} hint={flow === 'me-shop' && shop ? `Then to ${shop.name}` : shop && !isService ? `From ${shop.name}` : undefined} />}
      {cp.laundry && <LaundryOptions {...p} />}
      {!isService && (
        <div className="field"><label>How should it travel? <span className="muted small">({km} km{p.approx ? ', estimate' : ' by road'})</span></label>
          {tooFar && <div className="err-box" role="alert">📏 This trip is about {km} km, which is beyond our delivery range of {maxRange} km. Choose a closer {flow === 'me-shop' ? 'place' : 'delivery address'} (use the dropdown above) or pick another shop.</div>}
          {p.recReason && !tooFar && <div className="pill-note" data-testid="rec-reason">💡 {p.recReason}</div>}
          <div className="modes">{allowed.map((m) => (
            <button type="button" key={m.id} disabled={!m.ok} className={'mode ' + (mode === m.id && m.ok ? 'on ' : '') + (!m.ok ? 'off ' : '') + (p.recMode === m.id ? 'rec' : '')} onClick={() => m.ok && setModeSel(m.id)} aria-pressed={mode === m.id} data-mode={m.id} title={m.ok ? '' : m.reason}>
              {p.recMode === m.id && <em className="rec-badge">Recommended</em>}
              <span style={{ fontSize: 22 }} aria-hidden="true">{m.emoji}</span><b>{lang === 'sw' && MODE_SW[m.id] ? MODE_SW[m.id] : m.label}</b>
              {m.price != null && m.ok && <span className="mode-price">{money(m.price)} <i>· ~{m.etaMinutes} min</i></span>}
              <small>{m.ok ? m.note : m.reason || `Only up to ${m.maxKm} km`}</small></button>))}</div>
          {!tooFar && allowed.some((m) => !m.ok) && <p className="muted small">Greyed-out vehicles can’t take this trip. Prices are delivery + service fee.</p>}
        </div>
      )}
      <WhenPick value={when} onChange={setWhen} cfg={cfg} />
      {!isService && <RiderNear riders={p.riders} when={when} />}
      {!isService && <label className="check"><input type="checkbox" checked={rush} onChange={(e) => setRush(e.target.checked)} /> ⚡ Rush delivery (+{Math.round(((cfg?.pricing?.rushMultiplier || 1.4) - 1) * 100)}%)</label>}
      <div className="field"><label htmlFor="rn">Anything the {isService ? 'provider' : 'rider'} should know?</label><input id="rn" value={rideNotes} onChange={(e) => setRideNotes(e.target.value)} placeholder="Call on arrival, security gate, fragile…" /></div>
    </div>
  )
}

function LaundryOptions({ shop, speed, setSpeed, returnMode, setReturnMode, sameReturn, setSameReturn, returnTo, setReturnTo, retQ, cfg, itemsTotal }) {
  const h = cfg?.orders?.laundryPrepHours || { standard: 48, express: 24 }
  const pct = Math.round(((cfg?.orders?.expressMultiplier || 1.25) - 1) * 100)
  return (
    <>
      <div className="field"><label>Turnaround</label>
        <div className="seg full"><button type="button" className={speed === 'standard' ? 'on' : ''} onClick={() => setSpeed('standard')}>Standard · {h.standard}h</button>
          <button type="button" className={speed === 'express' ? 'on' : ''} onClick={() => setSpeed('express')}>Express · {h.express}h (+{pct}%)</button></div></div>
      <div className="field"><label>After washing at {shop?.name}</label>
        <div className="stack">{[
          ['auto', '🚚 Bring it back to me when ready', 'We collect from the laundry and deliver automatically the moment it is ready.'],
          ['later', '🕒 I’ll request the return trip later', 'You choose when the runner goes.'],
          ['self', '🚶 I’ll collect it myself', 'No return trip. We tell you when it is ready.'],
        ].map(([k, t, d]) => <button type="button" key={k} className={'card opt ' + (returnMode === k ? 'selected' : '')} onClick={() => setReturnMode(k)}><b>{t}</b><div className="small muted">{d}</div></button>)}</div></div>
      {returnMode !== 'self' && (
        <div className="card note">
          <label className="check"><input type="checkbox" checked={sameReturn} onChange={(e) => setSameReturn(e.target.checked)} /> Return to the same place as pickup</label>
          {!sameReturn && <LocPick label="Bring my clothes to" value={returnTo} onChange={setReturnTo} />}
          {retQ && <div className="small">Return trip estimate: <b>{money(retQ.delivery + retQ.fee)}</b>. The laundry bill (about {money(itemsTotal)}) is settled with the order.</div>}
        </div>
      )}
    </>
  )
}

/* ---------- step 4 ---------- */
function ReviewStep(p) {
  const { routePts, cat, cp, flow, shop, lines, extras, qt, from, to, when, notes, rideNotes, mode, modeInfo, method, setMethod, phone, setPhone, error, user, cfg, returnMode, speed, retQ } = p
  const isService = flow === 'at-me'
  const q = qt.q
  const markers = useMemo(() => (isService ? [{ lat: to.lat, lng: to.lng, emoji: '🏠' }, { lat: shop.lat, lng: shop.lng, emoji: cat.emoji, label: shop.name }] : [{ lat: from.lat, lng: from.lng, emoji: '🅰️', label: from.name }, { lat: to.lat, lng: to.lng, emoji: '🅱️', label: to.name }]), [from.lat, from.lng, to.lat, to.lng, shop?.name])
  const nLines = lines.length + extras.length
  const pp = useProviderPay(shop?.kind === 'provider' ? shop.id : null)
  const direct = pp.mode === 'direct' && !isService && !cp.laundry && (q?.budget || 0) > 0
  const flags = cfg?.flags || {}
  const methods = [['mpesa', 'M-Pesa'], ...(flags.walletEnabled !== false ? [['wallet', `Wallet (${money(user.walletBalance)})`]] : []), ...(flags.cashOnDelivery !== false ? [['cash', 'Cash']] : [])]
  return (
    <div className="stack">
      <h2 className="h2">Review & pay</h2>
      <MapView height={170} center={from} fitKey={from.lat + ',' + to.lat + (routePts ? 'r' : '')} markers={markers} routes={routePts ? [{ id: 'trip', points: routePts, color: ROUTE_COLOR }] : []} line={routePts ? null : isService ? [shop, to] : [from, to]} />
      <div className="card small">
        <div className="row between"><span className="muted">{isService ? 'Provider' : flow === 'route' ? 'Route' : cp.laundry ? 'Laundry' : 'Shop'}</span><b className="right">{shop ? shop.name : `${from.name} → ${to.name}`}</b></div>
        {!isService && <div className="row between"><span className="muted">{cp.laundry ? 'Collect from' : 'From'}</span><b className="right">{from.name}{from.landmark ? ` · ${from.landmark}` : ''}</b></div>}
        <div className="row between"><span className="muted">{isService ? 'At' : cp.laundry ? 'Take to' : 'Deliver to'}</span><b className="right">{to.name}{to.landmark ? ` · ${to.landmark}` : ''}</b></div>
        <div className="row between"><span className="muted">When</span><b>{whenLabel(when)}</b></div>
        {!isService && modeInfo && <div className="row between"><span className="muted">Vehicle</span><b>{modeInfo.emoji} {modeInfo.label}</b></div>}
        {cp.laundry && <div className="row between"><span className="muted">Turnaround</span><b>{speed === 'express' ? 'Express' : 'Standard'}</b></div>}
        {cp.laundry && <div className="row between"><span className="muted">Return</span><b>{{ auto: 'Auto, when ready', later: 'I will request it', self: 'I will collect' }[returnMode]}</b></div>}
      </div>
      {nLines > 0 && (
        <div className="card small"><b>{cp.itemsLabel}</b>
          {lines.map((l) => <div key={l.itemId} className="row between"><span>{l.qty} × {l.name} <span className="muted">({l.unit})</span></span><b>{money(l.price * l.qty)}</b></div>)}
          {extras.map((e) => <div key={e.id} className="row between"><span>{e.qty} × {e.name} <span className="muted">(extra)</span></span><b>{e.price ? money(e.price * e.qty) : 'TBC'}</b></div>)}
        </div>
      )}
      {(notes || rideNotes) && <div className="card small muted">{notes && <div>📝 {notes}</div>}{rideNotes && <div>🛵 {rideNotes}</div>}</div>}
      <div className="card receipt" aria-live="polite">
        {qt.loading && !q && <Skeleton h={90} />}
        {qt.error && <ErrorBox error={qt.error} />}
        {q && (<>
          <div className="row between"><span>{isService ? 'Travel fee' : `Delivery${modeInfo ? ` (${modeInfo.label})` : ''}`}</span><b>{money(q.delivery)}</b></div>
          {q.breakdown && !isService && (
            <div className="fee-break small muted" data-testid="fee-breakdown">
              <div className="row between"><span>Base fare</span><span>{money(q.breakdown.base)}</span></div>
              {q.breakdown.nearby > 0 && <div className="row between green"><span>Nearby discount</span><span>−{money(q.breakdown.nearby)}</span></div>}
              <div className="row between"><span>Distance ({q.km} km{q.distanceSource === 'estimate' ? ', est.' : ' by road'})</span><span>{money(q.breakdown.distance)}</span></div>
              {q.breakdown.handling > 0 && <div className="row between"><span>Items & handling ({q.weightClass} load)</span><span>{money(q.breakdown.handling)}</span></div>}
              {q.breakdown.rushHour > 0 && <div className="row between"><span>Rush-hour surcharge</span><span>{money(q.breakdown.rushHour)}</span></div>}
              {q.breakdown.rush > 0 && <div className="row between"><span>Rush delivery</span><span>{money(q.breakdown.rush)}</span></div>}
            </div>)}
          {q.servicePrice > 0 && <div className="row between"><span>{cp.itemsLabel}</span><b>{money(q.servicePrice)}</b></div>}
          {q.budget > 0 && <div className="row between"><span>{direct ? 'Items (you pay the shop directly)' : 'Item budget (held)'}</span><b>{money(q.budget)}</b></div>}
          <div className="row between"><span>Service fee</span><b>{money(q.fee)}</b></div>
          {q.night > 0 && <div className="row between"><span>Night surcharge</span><b>{money(q.night)}</b></div>}
          <hr /><div className="row between big"><span>Pay now</span><b>{money(direct ? q.total - q.budget : q.total)}</b></div>
          {cp.laundry && returnMode === 'self' && <div className="small muted">You collect from the laundry yourself, no return trip.</div>}
          {cp.laundry && returnMode !== 'self' && retQ && <div className="small muted">Return trip (about {money(retQ.delivery + retQ.fee)}) is charged when you request it.</div>}
          {q.budget > 0 && <div className="small muted">Unused item budget is refunded to your wallet after the receipt.</div>}
          <div className="muted small" data-testid="expected-time">⏱ Expected total time ~{q.expectedMinutes || q.etaMin} min{q.phases ? ` (${q.phases.dispatchMin} to find a rider${q.phases.dwellShopMin ? ` + ${q.phases.dwellShopMin} at the shop` : ''} + ${q.phases.travelMin} riding${q.phases.dwellHandoverMin ? ` + ${q.phases.dwellHandoverMin} handover` : ''})` : ''} · 4-digit handover code included</div></>)}
      </div>
      {q && <MoneyBreakdown q={q} direct={direct} custom={shop?.kind === 'custom'} shopName={shop?.name} />}
      {direct && <DirectPayCard shopName={shop?.name} methods={pp.methods} amount={q.budget} />}
      <div className="field"><label>Pay with</label><div className="seg full" role="group">{methods.map(([k, l]) => <button type="button" key={k} className={method === k ? 'on' : ''} onClick={() => setMethod(k)}>{l}</button>)}</div></div>
      {method === 'mpesa' && <div className="field"><label htmlFor="ph">M-Pesa number</label><input id="ph" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" /></div>}
      {error && <p className="err" role="alert">{error}</p>}
    </div>
  )
}

function Summary({ cat, cp, shop, lines, extras, qt, itemsTotal, when, catName }) {
  const n = lines.reduce((s, l) => s + l.qty, 0) + extras.reduce((s, e) => s + e.qty, 0)
  const q = qt.q
  return (
    <div className="card basket">
      <b>{cat.emoji} {catName}</b>
      {shop && <div className="small muted">at {shop.name}</div>}
      <hr />
      {n === 0 ? <div className="small muted">Your basket is empty. Add items in step 2.</div> : (
        <>
          <div className="blines">{lines.slice(0, 6).map((l) => <div key={l.itemId} className="row between small"><span>{l.qty} × {l.name}</span><span>{money(l.price * l.qty)}</span></div>)}
            {extras.slice(0, 3).map((e) => <div key={e.id} className="row between small"><span>{e.qty} × {e.name}</span><span>{e.price ? money(e.price * e.qty) : 'TBC'}</span></div>)}</div>
          <div className="row between small"><span className="muted">{cp.itemsLabel}</span><b>{money(itemsTotal)}</b></div>
        </>
      )}
      {q && (<><hr /><div className="row between small"><span className="muted">Delivery & fees</span><b>{money(q.total - q.servicePrice - q.budget)}</b></div>
        <div className="row between big"><span>{cp.laundry ? 'Pay now' : 'Total'}</span><b>{money(q.total)}</b></div><div className="muted small">⏱ ~{q.etaMin} min · {whenLabel(when)}</div></>)}
      {qt.loading && !q && <div className="small muted">Pricing…</div>}
    </div>
  )
}

/* ---------- wizard ---------- */
function Wizard({ cat }) {
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const { user, refresh } = useAuth()
  const cfg = useConfig()
  const { here, catalog, catName: cn, toast, lang } = useStore()
  const flow = cat.flowType
  const cp = copyFor(cat.id)
  const names = STEP_NAMES[flow] || STEP_NAMES.route
  const isService = flow === 'at-me', isRoute = flow === 'route'
  const catName = cn(cat)
  const me0 = useMemo(() => (here.source === 'gps' ? { key: 'gps', name: 'My location', lat: here.lat, lng: here.lng, landmark: '' } : areaLoc(catalog.areas.find((a) => a.name === here.name) || catalog.areas[0])), []) // eslint-disable-line
  const [step, setStep] = useState(0)
  const [shop, setShop] = useState(null)
  const [me, setMe] = useState(me0)
  const { data: stations } = useApi('/stations')
  const stationQ = sp.get('station')
  const [rFrom, setRFrom] = useState(me0)
  const [rTo, setRTo] = useState(() => areaLoc(catalog.areas.find((a) => a.id !== me0.areaId) || catalog.areas[0]))
  const [qty, setQty] = useState({}), [ask, setAsk] = useState({}), [extras, setExtras] = useState([])
  const [notes, setNotes] = useState(''), [subs, setSubs] = useState('similar')
  const [modeSel, setModeSel] = useState(null) // null = let the server recommend
  const [rush, setRush] = useState(false)
  const [when, setWhen] = useState({ day: 'asap' })
  const [rideNotes, setRideNotes] = useState('')
  const [speed, setSpeed] = useState('standard'), [returnMode, setReturnMode] = useState('auto'), [sameReturn, setSameReturn] = useState(true), [returnTo, setReturnTo] = useState(me0)
  const [method, setMethod] = useState('mpesa')
  const [phone, setPhone] = useState(user?.phone ? '0' + String(user.phone).replace(/^254/, '') : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [pay, setPay] = useState(null) // {orderId, paymentId, amount}

  // preselected provider (?provider=id)
  const preId = sp.get('provider')
  useEffect(() => {
    if (!preId) return
    api.get(`/providers/${preId}`).then((full) => { setShop({ kind: 'provider', id: full.id, name: full.businessName, lat: full.lat, lng: full.lng, areaId: full.areaId, full }); setStep(isRoute ? 0 : 1) }).catch(() => {})
  }, [preId]) // eslint-disable-line
  const placeQ = sp.get('place')
  useEffect(() => { // a place picked from search or the map becomes the shop
    if (!placeQ) return
    api.get(`/places/${encodeURIComponent(placeQ)}`).then((p) => {
      setShop({ kind: 'custom', name: p.name, lat: p.lat, lng: p.lng, areaId: p.areaId, placeId: p.id })
      if (isRoute) setRFrom({ key: 'pl:' + p.id, name: p.name, lat: p.lat, lng: p.lng, areaId: p.areaId, landmark: '' })
    }).catch(() => {})
  }, [placeQ]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // station prefill for parcels
    const s = stations?.find((x) => x.id === stationQ)
    if (s) setRFrom({ key: 'st:' + s.id, name: s.name, lat: s.lat, lng: s.lng, areaId: s.areaId, landmark: '' })
  }, [stations, stationQ])

  const groups = useMemo(() => {
    const g = shop?.full?.items || []
    const f = g.map((x) => ({ ...x, items: x.items.filter((i) => !i.categoryId || i.categoryId === cat.id) })).filter((x) => x.items.length)
    return f.length ? f : g
  }, [shop, cat.id])
  const allItems = useMemo(() => groups.flatMap((g) => g.items), [groups])
  const lines = useMemo(() => allItems.filter((i) => qty[i.id] > 0).map((i) => ({ itemId: i.id, name: i.name, unit: i.unit, qty: qty[i.id], price: i.price == null ? Number(ask[i.id]) || 0 : i.price, ask: i.price == null })), [allItems, qty, ask])
  const itemsTotal = lines.reduce((s, l) => s + l.price * l.qty, 0) + extras.reduce((s, e) => s + (Number(e.price) || 0) * e.qty, 0)

  const from = isRoute ? rFrom : flow === 'me-shop' ? me : shop || me
  const to = isRoute ? rTo : flow === 'me-shop' ? shop || me : me
  const rf = cfg?.pricing?.roadFactor || 1.3
  const mode0 = isService ? (cat.defaultMode || 'boda') : modeSel || cat.defaultMode || 'boda'
  const hasEnds = from?.lat != null && to?.lat != null && (isRoute || !!shop || flow === 'me-shop' && !!shop)
  const rt = useRoute(hasEnds ? from : null, hasEnds ? to : null, mode0)
  const approx = !rt.route || rt.route.approximate
  const km = rt.route && !rt.route.approximate ? Math.max(0.3, rt.route.km) : Math.max(0.3, +(haversine(from, to) * rf).toFixed(1))
  const routePts = rt.points && rt.points.length > 1 ? rt.points : null
  const byDist = isService ? [] : modesFor(cfg?.modes, km)
  const maxRange = Math.max(0, ...Object.values(cfg?.modes || {}).map((m) => m.maxKm || 0))
  const tooFar = !isService && !!cfg?.modes && byDist.length === 0
  const okIds = byDist.map((m) => m.id)
  const userMode = modeSel && okIds.includes(modeSel) ? modeSel : null
  const ready = isRoute || !!shop
  const r4 = (n) => Math.round(n * 1e4) / 1e4 // GPS jitter must not trigger a new quote every second
  const itemCount = lines.reduce((n, l) => n + l.qty, 0) + extras.reduce((n, e) => n + e.qty, 0)
  const qparams = ready && to?.lat != null && !tooFar ? {
    catId: cat.id, mode: isService ? (cat.defaultMode || 'boda') : userMode || 'auto', to: { lat: r4(to.lat), lng: r4(to.lng) }, itemsTotal: Math.round(itemsTotal), itemCount, rush: isService ? false : rush,
    ...(!isService ? { from: { lat: r4(from.lat), lng: r4(from.lng) } } : {}), ...(shop?.kind === 'provider' ? { providerId: shop.id } : {}), ...(cp.laundry ? { laundry: { speed } } : {}),
    ...(when.day !== 'asap' && !whenError(when, cfg) ? { when: whenBody(when) } : {}),
  } : null
  const qt = useQuote(qparams)
  // vehicles come from the server table (price + ETA + reason); until it answers show distance-only availability
  const vt = qt.q?.vehicles
  const allowed = isService ? [] : vt ? vt.map((v) => ({ id: v.mode, ...(cfg?.modes?.[v.mode] || {}), ...v })) : Object.entries(cfg?.modes || {}).map(([id, m]) => ({ id, ...m, ok: km <= m.maxKm, reason: km <= m.maxKm ? '' : `Only up to ${m.maxKm} km` })).sort((a, b) => a.maxKm - b.maxKm)
  const mode = isService ? (cat.defaultMode || 'boda') : userMode || qt.q?.mode || (okIds.includes('boda') ? 'boda' : okIds[0]) || cat.defaultMode
  const modeInfo = cfg?.modes?.[mode] && { id: mode, ...cfg.modes[mode] }
  const recMode = qt.q?.recommendedMode, recReason = qt.q?.recommendedReason
  const retTo = sameReturn ? me : returnTo
  const retKm = cp.laundry && shop && retTo?.lat != null ? Math.max(0.3, +(haversine(shop, retTo) * rf).toFixed(1)) : 0 // estimate for picking a vehicle; the server prices the real road km
  const retModes = modesFor(cfg?.modes, retKm)
  const retMode = (retModes.find((m) => m.id === 'boda') || retModes[0] || {}).id
  const retQ = useQuote(cp.laundry && shop && retTo?.lat != null && returnMode !== 'self' && retMode ? { catId: cat.id, mode: retMode, from: { lat: r4(shop.lat), lng: r4(shop.lng) }, to: { lat: r4(retTo.lat), lng: r4(retTo.lng) }, itemsTotal: 0, rush: false } : null).q
  // if the server says the mode is too far, switch to one it allows
  useEffect(() => { const am = qt.error?.fields?.availableModes; if (am && am.split(',')[0]) setModeSel(am.split(',')[0]) }, [qt.error])

  const validate = (s) => {
    if (s === 0) { if (!isRoute && !shop) return `Choose ${cp.placeNoun ? 'a ' + cp.placeNoun : 'a place'} or type your own.`; if (isRoute && km <= 0.3) return 'Pick two different places for the route.' }
    if (s === 1) {
      if (lines.some((l) => l.ask && l.price <= 0)) return 'Enter an amount for each item you added.'
      if (isService && lines.length === 0) return 'Pick at least one service.'
      if (lines.length + extras.length === 0 && notes.trim().length < 3) return 'Add at least one item, or describe what you need in the notes.'
    }
    if (s === 2 && !isRoute && !me?.lat) return 'Choose where we should go.'
    if (s >= 2 && tooFar) return `That trip is about ${km} km. We currently deliver up to ${maxRange} km, so please choose a closer place.`
    if (s === 2 && whenError(when, cfg)) return whenError(when, cfg)
    return ''
  }
  const go = (n) => { setStep(n); setError(''); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  // red boxes on exactly what is missing, not just a message
  const flag = () => setTimeout(() => {
    if (step === 1) document.querySelectorAll('.askbox input').forEach((el) => { if (!(Number(el.value) > 0)) markField(el, 'Enter the amount') })
    if (step === 0 && !isRoute && !shop) { const el = document.querySelector('.card.custom input'); if (el) markField(el, 'Type the name, or choose one above') }
  }, 30)
  const next = () => { const e = validate(step); if (e) { flag(); return setError(e) } go(step + 1) }

  const submit = async () => {
    for (let s = 0; s < 3; s++) { const e = validate(s); if (e) { go(s); return setTimeout(() => setError(e), 0) } }
    if (!qt.q) return setError(qt.error?.message || 'Still working out the price, try again in a moment.')
    if (method === 'mpesa' && !validPhone(phone)) return markFields({ phone: 'Enter a valid number' }), setError('Enter a valid Safaricom/Airtel number, e.g. 0712 345 678.')
    if (method === 'wallet' && user.walletBalance < qt.q.total - dAmt) return setError(`Wallet balance ${money(user.walletBalance)} is too low. Top up or choose M-Pesa.`)
    setBusy(true); setError('')
    const body = {
      catId: cat.id, mode, payMethod: method, rush: isService ? false : rush, notes: notes.trim() || undefined, rideNotes: rideNotes.trim() || undefined, ...(cp.subs ? { subs } : {}), when: whenBody(when),
      dropoff: toPlace(to), ...(isService ? {} : { pickup: toPlace(from) }),
      lines: lines.map((l) => ({ itemId: l.itemId, name: l.name, qty: l.qty, price: l.price })), extras: extras.map((e) => ({ id: e.id, name: e.name, qty: e.qty, price: Number(e.price) || 0 })),
      ...(shop?.kind === 'provider' ? { providerId: shop.id } : {}), ...(shop?.kind === 'custom' ? { customShop: { name: shop.name, lat: shop.lat, lng: shop.lng, areaId: shop.areaId } } : {}),
      ...(method === 'mpesa' ? { phone } : {}), ...(cp.laundry ? { laundry: { speed, returnMode, returnTo: toPlace(retTo) } } : {}),
    }
    try {
      const o = await api.post('/orders', body)
      if (method === 'wallet') refresh().catch(() => {})
      if (o.paymentError) toast(o.paymentError, 'err')
      if (method === 'mpesa' && o.payment) setPay({ orderId: o.id, paymentId: o.payment.id, amount: o.total })
      else nav(`/track/${o.id}?new=1`, { replace: true })
    } catch (e) {
      const f = e.fields ? Object.values(e.fields).filter((v) => typeof v === 'string').join(' · ') : ''
      setError(e.message + (f && !e.message.includes(f) ? ` (${f})` : ''))
    } finally { setBusy(false) }
  }
  const retryPay = async () => {
    try { const p = await api.post('/payments/mpesa/stk', { orderId: pay.orderId, phone }); setPay({ ...pay, paymentId: p.id }) } catch (e) { toast(e.message, 'err'); nav(`/track/${pay.orderId}`, { replace: true }) }
  }

  const sp2 = { riders: qt.q?.riders, routePts, approx, recMode, recReason, cat, cp, flow, shop, me, setMe, from, to, km, tooFar, maxRange, allowed, mode, modeInfo, setModeSel, when, setWhen, rush, setRush, rideNotes, setRideNotes, speed, setSpeed, returnMode, setReturnMode, sameReturn, setSameReturn, returnTo, setReturnTo, retQ, cfg, lang, itemsTotal }
  const last = step === names.length - 1
  const pp = useProviderPay(shop?.kind === 'provider' ? shop.id : null)
  const dAmt = pp.mode === 'direct' && flow !== 'at-me' && !cp.laundry && qt.q ? qt.q.budget || 0 : 0 // goods money paid straight to the shop
  const total = qt.q ? qt.q.total - dAmt : undefined
  return (
    <div className="page wide">
      <button className="back" onClick={() => (step > 0 ? go(step - 1) : nav(-1))}>← {step > 0 ? 'Back' : 'Cancel'}</button>
      <h1 className="h1">{cat.emoji} {catName}</h1>
      <Stepper names={names} step={step} onJump={go} />
      <div className="wiz">
        <div className="wiz-main">
          {step === 0 && (isRoute ? <RouteStep cp={cp} from={rFrom} setFrom={setRFrom} to={rTo} setTo={setRTo} km={km} routePts={routePts} approx={approx} /> : <PlaceStep cat={cat} cp={cp} shop={shop} setShop={(s) => { setShop(s); setQty({}); setError('') }} me={me} />)}
          {step === 1 && <ItemsStep cat={cat} cp={cp} shop={shop} groups={groups} qty={qty} setQty={setQty} ask={ask} setAsk={setAsk} extras={extras} setExtras={setExtras} notes={notes} setNotes={setNotes} subs={subs} setSubs={setSubs} />}
          {step === 2 && <DeliveryStep {...sp2} />}
          {step === 3 && <ReviewStep {...sp2} lines={lines} extras={extras} qt={qt} notes={notes} method={method} setMethod={setMethod} phone={phone} setPhone={setPhone} error={error} user={user} />}
          {error && step !== 3 && <p className="err" role="alert">{error}</p>}
        </div>
        <aside className="wiz-side">
          <Summary cat={cat} cp={cp} shop={shop} lines={lines} extras={extras} qt={qt} itemsTotal={itemsTotal} when={when} catName={catName} />
          <button className="btn full lg" onClick={last ? submit : next} disabled={busy}>{busy ? 'Placing…' : last ? `Place order${total ? ' · ' + money(total) : ''}` : 'Continue →'}</button>
        </aside>
      </div>
      <div className="wiz-bar">
        <div><div className="muted small">{total ? (cp.laundry ? 'Pay now' : 'Total') : names[step]}</div><b>{total ? money(total) : '—'}</b></div>
        <button className="btn lg" onClick={last ? submit : next} disabled={busy}>{busy ? 'Placing…' : last ? 'Place order' : 'Continue →'}</button>
      </div>
      {pay && <PaySheet paymentId={pay.paymentId} amount={pay.amount} phone={phone} onSuccess={() => { refresh().catch(() => {}); nav(`/track/${pay.orderId}?new=1`, { replace: true }) }} onRetry={retryPay} onClose={() => nav(`/track/${pay.orderId}`, { replace: true })} />}
    </div>
  )
}
