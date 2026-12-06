import React, { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { useAuth } from '../auth/AuthProvider'
import { useApi } from '../api/hooks'
import PlaceSheet from './PlaceSheet'

// Location chooser: GPS, a saved address, an area or a Shughuli Point, or the full picker (area -> place -> pin -> details).
// value: { key, name, lat, lng, landmark, areaId, building?, unit?, floor?, notes?, contactPhone?, placeId? }
const SEP = ' · '
export const composeLandmark = (v) => [v.building && v.building !== v.name ? v.building : '', v.unit && `Unit ${v.unit}`, v.floor && `Floor ${v.floor}`, v.landmark, v.notes].filter(Boolean).join(SEP).slice(0, 200)
export const toPlace = (v) => {
  const lm = composeLandmark(v)
  return {
    name: v.name, lat: v.lat, lng: v.lng, ...(lm ? { landmark: lm } : {}), ...(v.areaId ? { areaId: v.areaId } : {}),
    ...(v.building ? { building: v.building } : {}), ...(v.unit ? { unit: v.unit } : {}), ...(v.floor ? { floor: v.floor } : {}),
    ...(v.notes ? { notes: v.notes } : {}), ...(v.contactPhone ? { contactPhone: v.contactPhone } : {}), ...(v.placeId ? { placeId: v.placeId } : {}),
  }
}
export const areaLoc = (a, landmark = '') => ({ key: 'area:' + a.id, name: a.name, lat: a.lat, lng: a.lng, areaId: a.id, landmark })
export const addrLoc = (a) => ({ key: 'addr:' + a.id, name: a.building ? `${a.label} · ${a.building}` : a.label, lat: a.lat, lng: a.lng, areaId: a.areaId, landmark: a.landmark || '', building: a.building || '', unit: a.unit || '', floor: a.floor || '', notes: a.notes || '', contactPhone: a.contactPhone || '', placeId: a.placeId || undefined })

export default function LocPick({ label, value, onChange, hint, role = 'dropoff' }) {
  const { catalog, gps, locate } = useStore()
  const { user } = useAuth()
  const { data: addrs } = useApi('/me/addresses', undefined, { skip: !user })
  const { data: stations } = useApi('/stations')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [sheet, setSheet] = useState(false)
  const areas = catalog.areas || []
  const known = useMemo(() => {
    const m = {}
    areas.forEach((a) => { m['area:' + a.id] = areaLoc(a) })
    ;(stations || []).forEach((s) => { m['st:' + s.id] = { key: 'st:' + s.id, name: s.name, lat: s.lat, lng: s.lng, areaId: s.areaId } })
    ;(addrs || []).forEach((a) => { m['addr:' + a.id] = addrLoc(a) })
    if (gps) m.gps = { key: 'gps', name: 'My location', lat: gps.lat, lng: gps.lng }
    if (value?.key === 'gps' && !m.gps) m.gps = value
    if (value?.key?.startsWith('pin:')) m[value.key] = value
    return m
  }, [areas, stations, addrs, gps, value?.key]) // eslint-disable-line

  const pick = (key) => { const o = known[key]; if (o) onChange({ ...o, landmark: o.landmark || value?.landmark || '' }) }
  const doLocate = async () => {
    setBusy(true); setErr('')
    try { const g = await locate(); onChange({ key: 'gps', name: 'My location', lat: g.lat, lng: g.lng, landmark: value?.landmark || '' }) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const id = 'lp-' + label.replace(/\W/g, '')
  const detail = value ? composeLandmark({ ...value, landmark: '' }) : ''
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="locrow">
        <select id={id} value={value?.key || ''} onChange={(e) => pick(e.target.value)}>
          {!value?.key && <option value="">Choose…</option>}
          {value?.key?.startsWith('pin:') && <option value={value.key}>📌 {value.name}</option>}
          {known.gps && <option value="gps">📡 My location (GPS)</option>}
          {(addrs || []).length > 0 && <optgroup label="My addresses">{addrs.map((a) => <option key={a.id} value={'addr:' + a.id}>{a.kind === 'work' ? '💼' : '🏠'} {a.label}</option>)}</optgroup>}
          <optgroup label="Areas">{areas.map((a) => <option key={a.id} value={'area:' + a.id}>{a.name}</option>)}</optgroup>
          {(stations || []).length > 0 && <optgroup label="Shughuli Points">{stations.map((s) => <option key={s.id} value={'st:' + s.id}>🏪 {s.name}</option>)}</optgroup>}
        </select>
        <button type="button" className="btn ghost sm" onClick={doLocate} disabled={busy}>{busy ? '…' : '📡 GPS'}</button>
      </div>
      <button type="button" className="btn ghost sm full" onClick={() => setSheet(true)}>📍 {value?.key?.startsWith('pin:') ? 'Edit pin & details' : 'Find exact place, pin & details'}</button>
      {detail && <div className="small muted">📝 {detail}</div>}
      <input value={value?.landmark || ''} onChange={(e) => onChange({ ...value, landmark: e.target.value })} placeholder="Landmark, house no., gate colour, floor…" aria-label={`${label} landmark`} />
      {hint && <span className="muted small">{hint}</span>}
      {err && <span className="err small" role="alert">{err}</span>}
      {sheet && <PlaceSheet title={label} role={role} initial={value?.key?.startsWith('pin:') || value?.key?.startsWith('addr:') ? value : value ? { areaId: value.areaId, lat: value.lat, lng: value.lng, approximate: true } : undefined} onClose={() => setSheet(false)} onDone={(v) => { setSheet(false); onChange(v) }} />}
    </div>
  )
}
