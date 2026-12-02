import React, { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { useAuth } from '../auth/AuthProvider'
import { useApi } from '../api/hooks'

// Location chooser: GPS, a saved address, an area or a Shughuli Point, plus a free-text landmark.
// value: { key, name, lat, lng, landmark, areaId }
export const toPlace = (v) => ({ name: v.name, lat: v.lat, lng: v.lng, ...(v.landmark ? { landmark: v.landmark } : {}), ...(v.areaId ? { areaId: v.areaId } : {}) })
export const areaLoc = (a, landmark = '') => ({ key: 'area:' + a.id, name: a.name, lat: a.lat, lng: a.lng, areaId: a.id, landmark })

export default function LocPick({ label, value, onChange, hint }) {
  const { catalog, gps, locate } = useStore()
  const { user } = useAuth()
  const { data: addrs } = useApi('/me/addresses', undefined, { skip: !user })
  const { data: stations } = useApi('/stations')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const areas = catalog.areas || []
  const known = useMemo(() => {
    const m = {}
    areas.forEach((a) => { m['area:' + a.id] = areaLoc(a) })
    ;(stations || []).forEach((s) => { m['st:' + s.id] = { key: 'st:' + s.id, name: s.name, lat: s.lat, lng: s.lng, areaId: s.areaId } })
    ;(addrs || []).forEach((a) => { m['addr:' + a.id] = { key: 'addr:' + a.id, name: a.label, lat: a.lat, lng: a.lng, areaId: a.areaId, landmark: a.landmark || '' } })
    if (gps) m.gps = { key: 'gps', name: 'My location', lat: gps.lat, lng: gps.lng }
    if (value?.key === 'gps' && !m.gps) m.gps = value
    return m
  }, [areas, stations, addrs, gps, value?.key]) // eslint-disable-line

  const pick = (key) => { const o = known[key]; if (o) onChange({ ...o, landmark: o.landmark || value?.landmark || '' }) }
  const doLocate = async () => {
    setBusy(true); setErr('')
    try { const g = await locate(); onChange({ key: 'gps', name: 'My location', lat: g.lat, lng: g.lng, landmark: value?.landmark || '' }) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const id = 'lp-' + label.replace(/\W/g, '')
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="locrow">
        <select id={id} value={value?.key || ''} onChange={(e) => pick(e.target.value)}>
          {!value?.key && <option value="">Choose…</option>}
          {known.gps && <option value="gps">📡 My location (GPS)</option>}
          {(addrs || []).length > 0 && <optgroup label="My addresses">{addrs.map((a) => <option key={a.id} value={'addr:' + a.id}>{a.label}</option>)}</optgroup>}
          <optgroup label="Areas">{areas.map((a) => <option key={a.id} value={'area:' + a.id}>{a.name}</option>)}</optgroup>
          {(stations || []).length > 0 && <optgroup label="Shughuli Points">{stations.map((s) => <option key={s.id} value={'st:' + s.id}>🏪 {s.name}</option>)}</optgroup>}
        </select>
        <button type="button" className="btn ghost sm" onClick={doLocate} disabled={busy}>{busy ? '…' : '📡 GPS'}</button>
      </div>
      <input value={value?.landmark || ''} onChange={(e) => onChange({ ...value, landmark: e.target.value })} placeholder="Landmark, house no., gate colour, floor…" aria-label={`${label} landmark`} />
      {hint && <span className="muted small">{hint}</span>}
      {err && <span className="err small" role="alert">{err}</span>}
    </div>
  )
}
