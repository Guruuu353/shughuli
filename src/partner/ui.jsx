import React, { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { api } from '../api/client'
import { DAYS, DAY_LABEL, errMsg, useToast } from './lib'

export const Loading = ({ text = 'Loading…' }) => <div className="pt-center"><div className="spinner" /><p className="muted small">{text}</p></div>
export const ErrorBox = ({ error, onRetry }) => (
  <div className="pt-error"><b>Could not load</b><p className="small">{errMsg(error)}</p>{onRetry && <button className="btn sm" onClick={onRetry}>Try again</button>}</div>
)
export const Empty = ({ icon = '🫙', title, text, children }) => (
  <div className="pt-empty"><div className="pt-empty-i">{icon}</div><b>{title}</b>{text && <p className="muted small">{text}</p>}{children}</div>
)

export function Sheet({ title, onClose, children, wide }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])
  return (
    <div className="sheet-bg" onClick={onClose} style={{ zIndex: 2000 }}>
      <div className="sheet pt-sheet" style={wide ? { maxWidth: 640 } : undefined} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="sheet-h"><b>{title}</b><button className="x" onClick={onClose} aria-label="Close">✕</button></div>
        {children}
      </div>
    </div>
  )
}

export const Switch = ({ on, onChange, label, disabled }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className={'switch' + (on ? ' on' : '')} onClick={() => onChange(!on)}><i /></button>
)

export function Field({ label, hint, error, children, req }) {
  return (
    <div className="field pt-field">
      {label && <label>{label}{req && <em className="pt-req"> *</em>}</label>}
      {children}
      {hint && !error && <small className="muted">{hint}</small>}
      {error && <small className="err">{error}</small>}
    </div>
  )
}
export const TextIn = ({ label, hint, error, req, value, onChange, ...p }) => (
  <Field label={label} hint={hint} error={error} req={req}><input value={value ?? ''} onChange={(e) => onChange(e.target.value)} {...p} /></Field>
)
export const Area = ({ label, hint, error, req, value, onChange, rows = 3, ...p }) => (
  <Field label={label} hint={hint} error={error} req={req}><textarea rows={rows} value={value ?? ''} onChange={(e) => onChange(e.target.value)} {...p} /></Field>
)
export const Chips = ({ options, value = [], onChange, single }) => (
  <div className="chips">
    {options.map((o) => {
      const id = o.id ?? o, on = single ? value === id : value.includes(id)
      return <button type="button" key={id} className={'chip' + (on ? ' on' : '')} onClick={() => onChange(single ? id : on ? value.filter((x) => x !== id) : [...value, id])}>{o.label ?? o.name ?? o}</button>
    })}
  </div>
)

// Upload button + preview. kind image|video|doc. value = url.
export function Upload({ label, value, onChange, kind = 'image', hint, accept, compact, capture }) {
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const ref = useRef()
  const pick = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ''
    if (!f) return
    setBusy(true)
    try { const r = await api.upload(f, kind); onChange(r.url) } catch (er) { toast(errMsg(er), 'err') } finally { setBusy(false) }
  }
  const isImg = value && /\.(png|jpe?g|webp|gif|avif)(\?|$)/i.test(value)
  return (
    <div className={'pt-upload' + (compact ? ' compact' : '')}>
      {label && <label className="pt-upl-l">{label}</label>}
      <div className="row gap10">
        {value && (kind === 'video' ? <video src={value} className="pt-thumb" muted /> : isImg || kind === 'image' ? <img src={value} alt="" className="pt-thumb" /> : <a href={value} target="_blank" rel="noreferrer" className="pt-doc">📄 View</a>)}
        <button type="button" className="btn ghost sm" disabled={busy} onClick={() => ref.current.click()}>{busy ? 'Uploading…' : value ? 'Replace' : kind === 'doc' ? 'Upload file' : kind === 'video' ? 'Upload video' : 'Upload photo'}</button>
        {value && <button type="button" className="linkbtn" onClick={() => onChange('')}>Remove</button>}
      </div>
      {hint && <small className="muted">{hint}</small>}
      <input ref={ref} type="file" hidden accept={accept || (kind === 'image' ? 'image/*' : kind === 'video' ? 'video/*' : 'image/*,application/pdf')} capture={capture} onChange={pick} />
    </div>
  )
}

export function HoursEditor({ value = {}, onChange }) {
  const set = (d, patch) => onChange({ ...value, [d]: { ...(value[d] || { open: '08:00', close: '18:00' }), ...patch } })
  const all = (src) => { const v = {}; DAYS.forEach((d) => { v[d] = { ...value[src] } }); onChange(v) }
  return (
    <div className="stack">
      {DAYS.map((d) => {
        const h = value[d] || {}
        return (
          <div key={d} className="pt-hours">
            <b>{DAY_LABEL[d]}</b>
            <label className="check small"><input type="checkbox" checked={!h.closed} onChange={(e) => set(d, { closed: !e.target.checked, open: h.open || '08:00', close: h.close || '18:00' })} /> Open</label>
            {!h.closed ? <><input type="time" value={h.open || '08:00'} onChange={(e) => set(d, { open: e.target.value })} /><span>–</span><input type="time" value={h.close || '18:00'} onChange={(e) => set(d, { close: e.target.value })} /></> : <span className="muted small grow">Closed</span>}
          </div>
        )
      })}
      <div className="row gap8"><button type="button" className="linkbtn" onClick={() => all('mon')}>Copy Monday to all days</button></div>
    </div>
  )
}
export const defaultHours = () => Object.fromEntries(DAYS.map((d) => [d, d === 'sun' ? { closed: true, open: '09:00', close: '17:00' } : { open: '08:00', close: '19:00', closed: false }]))

// Click-to-pin map. value {lat,lng}
export function PinPicker({ value, onChange, center }) {
  const el = useRef(), map = useRef(), mk = useRef()
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const c = value?.lat != null ? [value.lat, value.lng] : center ? [center.lat, center.lng] : [-0.3031, 36.08]
    const m = L.map(el.current, { zoomControl: true }).setView(c, value?.lat != null ? 16 : 13)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m)
    m.on('click', (e) => onChange({ lat: +e.latlng.lat.toFixed(6), lng: +e.latlng.lng.toFixed(6) }))
    map.current = m
    setTimeout(() => { try { m.invalidateSize() } catch { /* gone */ } }, 250)
    return () => { try { m.remove() } catch { /* gone */ } map.current = null; mk.current = null }
    // eslint-disable-next-line
  }, [])
  useEffect(() => {
    const m = map.current; if (!m) return
    if (value?.lat != null) {
      if (!mk.current) mk.current = L.marker([value.lat, value.lng], { draggable: true }).addTo(m).on('dragend', (e) => { const p = e.target.getLatLng(); onChange({ lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6) }) })
      else mk.current.setLatLng([value.lat, value.lng])
    }
  }, [value?.lat, value?.lng]) // eslint-disable-line
  useEffect(() => { if (center && value?.lat == null && map.current) map.current.setView([center.lat, center.lng], 14) }, [center?.lat, center?.lng]) // eslint-disable-line
  const locate = () => {
    if (!navigator.geolocation) return setErr('This device cannot share location')
    setBusy(true); setErr('')
    navigator.geolocation.getCurrentPosition((p) => { setBusy(false); const v = { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) }; onChange(v); map.current?.setView([v.lat, v.lng], 16) },
      (e) => { setBusy(false); setErr(e.code === 1 ? 'Location permission denied' : 'Could not get your location') }, { enableHighAccuracy: true, timeout: 12000 })
  }
  return (
    <div className="stack">
      <div ref={el} className="map pt-pinmap" aria-label="Map: tap to drop your pin" />
      <div className="row gap10 between">
        <small className="muted">{value?.lat != null ? `Pinned: ${value.lat}, ${value.lng} (drag the pin to adjust)` : 'Tap the map to drop a pin on your exact location'}</small>
        <button type="button" className="btn ghost sm" onClick={locate} disabled={busy}>{busy ? 'Locating…' : '📍 Use my location'}</button>
      </div>
      {err && <small className="err">{err}</small>}
    </div>
  )
}

// simple inline SVG bar chart. data [{label, value}]
export function BarChart({ data, height = 140, fmt = (v) => v, color = 'var(--g)' }) {
  const max = Math.max(1, ...data.map((d) => d.value))
  const w = 100 / Math.max(1, data.length)
  return (
    <svg viewBox={`0 0 100 ${height / 3}`} preserveAspectRatio="none" className="pt-chart" style={{ height }} role="img" aria-label="Bar chart">
      {data.map((d, i) => {
        const h = (d.value / max) * (height / 3 - 9)
        return <g key={i}><rect x={i * w + w * 0.18} y={height / 3 - 7 - h} width={w * 0.64} height={Math.max(0.4, h)} rx="1" fill={color} opacity={d.value ? 1 : 0.25}><title>{d.label}: {fmt(d.value)}</title></rect></g>
      })}
    </svg>
  )
}
export const BarLabels = ({ data }) => <div className="pt-barlabels">{data.map((d, i) => <span key={i}>{d.label}</span>)}</div>

export const Progress = ({ pct }) => <div className="bar green-bar"><i style={{ width: Math.max(0, Math.min(100, pct)) + '%' }} /></div>
