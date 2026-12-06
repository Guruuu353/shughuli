import React, { useEffect, useMemo, useState } from 'react'
import { Sheet } from './ui'
import MapView from './MapView'
import { useStore } from '../lib/store'
import { useAuth } from '../auth/AuthProvider'
import { useApi } from '../api/hooks'
import { api } from '../api/client'
import { useDebounced } from '../lib/hooks'

export const KIND_EMOJI = { estate: '🏘️', building: '🏢', shop: '🏬', school: '🏫', hospital: '🏥', church: '⛪', market: '🧺', stage: '🚏', landmark: '📌', provider: '🏪', osm: '🗺️' }
const LABELS = [['home', '🏠 Home'], ['work', '💼 Work'], ['other', '📍 Other']]

/**
 * Location picker: area -> place (search / narrow down) -> draggable pin -> details.
 * role 'dropoff' asks for house/unit/floor/contact; role 'pickup' (a shop or office) narrows to the branch.
 * onDone(value) where value = {key, name, lat, lng, areaId, landmark, building, unit, floor, notes, contactPhone, kind, placeId, approximate}
 */
export default function PlaceSheet({ title = 'Choose a location', role = 'dropoff', initial, onClose, onDone, allowSave = true, asAddress = false }) {
  const { catalog, here, locate, toast } = useStore()
  const { user } = useAuth()
  const { data: addrs, reload: reloadAddrs } = useApi('/me/addresses', undefined, { skip: !user })
  const areas = catalog.areas || []
  const init = initial || {}
  const [areaId, setAreaId] = useState(init.areaId || '')
  const [q, setQ] = useState('')
  const dq = useDebounced(q.trim(), 250)
  const [parent, setParent] = useState(null)
  const [place, setPlace] = useState(init.placeId ? { id: init.placeId, name: init.building || init.name } : null)
  const [pin, setPin] = useState(init.lat != null ? { lat: init.lat, lng: init.lng } : null)
  const [approx, setApprox] = useState(!!init.approximate)
  const [f, setF] = useState({ building: init.building || '', unit: init.unit || '', floor: init.floor || '', landmark: init.landmark || '', notes: init.notes || '', contactPhone: init.contactPhone || '', kind: init.kind || 'home' })
  const [save, setSave] = useState(false)
  const [label, setLabel] = useState(init.label || '')
  const [isDefault, setIsDefault] = useState(!!init.isDefault)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const kinds = role === 'pickup' ? 'shop,market,building,landmark,hospital,school' : ''
  const res = useApi('/places/search', { q: dq, area: areaId || undefined, kind: kinds || undefined, parent: parent?.id, limit: 30 }, { deps: [dq, areaId, parent?.id], skip: !areaId && dq.length < 2 && !parent })
  const items = res.data?.items || []
  const area = areas.find((a) => a.id === areaId)
  const center = pin || area || here

  const choose = (p) => {
    if (p.children > 0 && !parent && p.source === 'place') { setParent(p); setQ(''); setPlace(p); setPin({ lat: p.lat, lng: p.lng }); setApprox(!!p.approximate); setAreaId(p.areaId || areaId); return }
    setPlace(p); setPin({ lat: p.lat, lng: p.lng }); setApprox(!!p.approximate && p.source === 'place'); if (p.areaId) setAreaId(p.areaId)
    setF((x) => ({ ...x, building: p.kind === 'estate' || p.source === 'osm' ? x.building : p.name }))
  }
  const pickAddr = (a) => {
    setPlace(a.placeId ? { id: a.placeId, name: a.building || a.label } : null); setPin({ lat: a.lat, lng: a.lng }); setApprox(false); setAreaId(a.areaId || '')
    setF({ building: a.building || '', unit: a.unit || '', floor: a.floor || '', landmark: a.landmark || '', notes: a.notes || '', contactPhone: a.contactPhone || '', kind: a.kind || 'home' })
  }
  const gps = async () => { try { const g = await locate(); setPin({ lat: g.lat, lng: g.lng }); setApprox(false); setPlace(null) } catch (e) { setErr(e.message) } }
  const chooseArea = (id) => { setAreaId(id); setParent(null); setPlace(null); const a = areas.find((x) => x.id === id); if (a) { setPin({ lat: a.lat, lng: a.lng }); setApprox(true) } }

  const markers = useMemo(() => [], [])
  const done = async () => {
    if (!pin) return setErr('Choose an area or place, then confirm the pin on the map.')
    if (role === 'dropoff' && !f.building.trim() && !place && !f.landmark.trim()) return setErr('Add the building or estate name, or a landmark, so the rider can find you.')
    const name = (f.building.trim() || place?.name || area?.name || 'Pinned location') + (f.unit.trim() ? ` · ${f.unit.trim()}` : '')
    const v = { key: 'pin:' + pin.lat.toFixed(5) + ',' + pin.lng.toFixed(5), name: name.slice(0, 120), lat: pin.lat, lng: pin.lng, areaId: area?.id || place?.areaId || undefined, landmark: f.landmark.trim(), building: f.building.trim(), unit: f.unit.trim(), floor: f.floor.trim(), notes: f.notes.trim(), contactPhone: f.contactPhone.trim(), kind: f.kind, placeId: place?.source === 'place' || (place?.id && !String(place.id).startsWith('osm:') && place.source !== 'provider') ? place.id : undefined }
    if (asAddress) {
      const nm = label.trim() || (LABELS.find((l) => l[0] === f.kind)?.[1] || 'Place').replace(/^\S+\s/, '')
      return onDone({ ...v, label: nm, isDefault })
    }
    if (save && user && allowSave) {
      setBusy(true)
      try {
        await api.post('/me/addresses', { label: (LABELS.find((l) => l[0] === f.kind)?.[1] || 'Place').replace(/^\S+\s/, '') + (f.building ? ' · ' + f.building : ''), areaId: v.areaId || null, lat: v.lat, lng: v.lng, landmark: v.landmark || null, building: v.building || null, unit: v.unit || null, floor: v.floor || null, notes: v.notes || null, kind: v.kind, contactPhone: v.contactPhone || null, placeId: v.placeId || null })
        reloadAddrs(); toast('Saved to My addresses', 'ok')
      } catch (e) { toast(e.message, 'err') } finally { setBusy(false) }
    }
    onDone(v)
  }
  useEffect(() => { setErr('') }, [pin?.lat, areaId, place?.id])
  return (
    <Sheet title={title} onClose={onClose}>
      {user && (addrs || []).length > 0 && (
        <div className="field"><label>My addresses</label>
          <div className="hscroll chips-row">{addrs.map((a) => <button type="button" key={a.id} className="chip" onClick={() => pickAddr(a)}>{a.kind === 'work' ? '💼' : a.kind === 'other' ? '📍' : '🏠'} {a.label}</button>)}</div></div>
      )}
      <div className="field"><label htmlFor="ps-area">1. Area</label>
        <div className="locrow"><select id="ps-area" value={areaId} onChange={(e) => chooseArea(e.target.value)}><option value="">Choose an area…</option>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          <button type="button" className="btn ghost sm" onClick={gps}>📡 GPS</button></div></div>
      <div className="field"><label htmlFor="ps-q">2. {role === 'pickup' ? 'Shop, branch or building' : 'Estate, building or landmark'}</label>
        <div className="search"><span aria-hidden="true">🔎</span><input id="ps-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder={role === 'pickup' ? 'e.g. Naivas, Westside, Naka Shopping' : 'e.g. Naka, Westside Mall, Level 5'} /></div>
        {parent && <div className="small"><button type="button" className="linkbtn" onClick={() => { setParent(null); setPlace(null) }}>← All places</button> Narrow down inside <b>{parent.name}</b>:</div>}
        {res.loading && !res.data && <div className="muted small">Searching…</div>}
        <div className="place-list" role="listbox" aria-label="Places">
          {items.filter((p) => !parent || p.id !== parent.id).map((p) => (
            <button type="button" key={p.source + p.id} role="option" aria-selected={place?.id === p.id} className={'place-row ' + (place?.id === p.id ? 'on' : '')} onClick={() => choose(p)}>
              <span aria-hidden="true">{KIND_EMOJI[p.source === 'provider' ? 'provider' : p.kind] || '📌'}</span>
              <span className="grow"><b>{p.name}</b><small>{[p.kind !== 'estate' && p.source === 'place' ? p.kind : '', p.areaName, p.source === 'provider' ? 'Shughuli partner' : p.source === 'osm' ? 'OpenStreetMap' : '', p.children > 0 ? `${p.children} inside` : ''].filter(Boolean).join(' · ')}</small></span>
              {p.children > 0 && !parent && <span aria-hidden="true">›</span>}
            </button>))}
          {items.length === 0 && (areaId || dq.length >= 2) && !res.loading && <div className="muted small">No match. Pick the area, then drag the pin to the spot.</div>}
        </div>
      </div>
      <div className="field"><label>3. Confirm the spot {approx && <span className="chip sm warn">approximate — drag the pin</span>}</label>
        <MapView height={190} center={center} zoom={15} fitKey={(pin ? 'p' : 'n') + (place?.id || '') + areaId} markers={markers} pin={pin} onPinMove={(lat, lng) => { setPin({ lat, lng }); setApprox(false) }} onMapClick={(lat, lng) => { setPin({ lat, lng }); setApprox(false) }} expandable />
        <span className="muted small">Tap the map or drag the pin onto the exact gate or door.</span></div>
      <div className="field"><label>4. Details</label>
        <input value={f.building} onChange={(e) => setF({ ...f, building: e.target.value })} placeholder={role === 'pickup' ? 'Shop / branch name' : 'Building or estate name'} aria-label="Building or estate" />
        {role === 'dropoff' && <div className="xrow2"><input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} placeholder="House / apt no." aria-label="House or apartment number" /><input value={f.floor} onChange={(e) => setF({ ...f, floor: e.target.value })} placeholder="Floor" aria-label="Floor" /></div>}
        <input value={f.landmark} onChange={(e) => setF({ ...f, landmark: e.target.value })} placeholder="Gate colour / landmark" aria-label="Gate or landmark" />
        <input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Delivery comments (e.g. call at the gate)" aria-label="Delivery comments" />
        {role === 'dropoff' && <input inputMode="tel" value={f.contactPhone} onChange={(e) => setF({ ...f, contactPhone: e.target.value })} placeholder="Contact phone for this stop" aria-label="Contact phone" />}
        {role === 'dropoff' && <div className="seg full" role="group" aria-label="Label">{LABELS.map(([k, l]) => <button type="button" key={k} className={f.kind === k ? 'on' : ''} onClick={() => setF({ ...f, kind: k })}>{l}</button>)}</div>}
      </div>
      {asAddress && <div className="field"><label htmlFor="ps-label">Name this address</label><input id="ps-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Home, Work, Mama’s…" maxLength={40} /><label className="check"><input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} /> Make default</label></div>}
      {user && allowSave && !asAddress && role === 'dropoff' && <label className="check"><input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} /> Save to my addresses</label>}
      {err && <p className="err small" role="alert">{err}</p>}
      <button type="button" className="btn full" onClick={done} disabled={busy}>{busy ? 'Saving…' : 'Use this location'}</button>
    </Sheet>
  )
}
