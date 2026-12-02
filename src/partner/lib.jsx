import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'

export const money = (n) => 'KES ' + Math.round(Number(n) || 0).toLocaleString('en-KE')
export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
export const DAY_LABEL = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' }
export const errMsg = (e) => e?.fields ? Object.values(e.fields).join(' · ') || e.message : e?.message || 'Something went wrong'

export function ago(iso) {
  if (!iso) return ''
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return Math.floor(s / 60) + ' min ago'
  if (s < 86400) return Math.floor(s / 3600) + ' h ago'
  return new Date(iso).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })
}
export const when = (iso) => (iso ? new Date(iso).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '')
export const store = {
  get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v) } catch { return d } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* ignore */ } },
  del: (k) => { try { localStorage.removeItem(k) } catch { /* ignore */ } },
}

/* ---------- toasts ---------- */
const ToastCtx = createContext(() => {})
export const useToast = () => useContext(ToastCtx)
export function ToastProvider({ children }) {
  const [list, setList] = useState([])
  const push = useCallback((text, kind = 'ok') => {
    const id = Math.random().toString(36).slice(2)
    setList((l) => [...l.slice(-3), { id, text, kind }])
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), kind === 'err' ? 5500 : 3200)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pt-toasts" role="status" aria-live="polite">{list.map((t) => <div key={t.id} className={'pt-toast ' + t.kind}>{t.text}</div>)}</div>
    </ToastCtx.Provider>
  )
}

export function useOnlineStatus() {
  const [on, setOn] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  useEffect(() => {
    const a = () => setOn(true), b = () => setOn(false)
    window.addEventListener('online', a); window.addEventListener('offline', b)
    return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b) }
  }, [])
  return on
}

/* ---------- alert sound / vibration ---------- */
let actx = null
export function unlockAudio() {
  try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume() } catch { /* no audio */ }
}
export function alertBeep(pattern = 3) {
  try { navigator.vibrate && navigator.vibrate([300, 150, 300, 150, 500]) } catch { /* ignore */ }
  try {
    unlockAudio(); if (!actx) return
    for (let i = 0; i < pattern; i++) {
      const o = actx.createOscillator(), g = actx.createGain()
      o.type = 'sine'; o.frequency.value = i % 2 ? 880 : 660
      o.connect(g); g.connect(actx.destination)
      const t = actx.currentTime + i * 0.28
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24)
      o.start(t); o.stop(t + 0.26)
    }
  } catch { /* ignore */ }
}
export function speak(text) {
  try { if ('speechSynthesis' in window) { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(text)) } } catch { /* ignore */ }
}

/* ---------- geo ---------- */
const rad = (d) => (d * Math.PI) / 180
export function hav(a, b) { // metres
  const R = 6371000, dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng)
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(s))
}
export function bearing(a, b) {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat))
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng))
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360
}
export const fmtDist = (m) => (m == null ? '' : m < 950 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' km')
export const fmtEta = (s) => (s == null ? '' : s < 60 ? '<1 min' : s < 3600 ? Math.round(s / 60) + ' min' : Math.floor(s / 3600) + ' h ' + Math.round((s % 3600) / 60) + ' min')
// distance from p to segment a-b in metres (equirectangular approx., fine at city scale) and the fraction along
function segDist(p, a, b) {
  const k = Math.cos(rad(p.lat)), m = 111320
  const px = (p.lng - a.lng) * k * m, py = (p.lat - a.lat) * m
  const bx = (b.lng - a.lng) * k * m, by = (b.lat - a.lat) * m
  const l2 = bx * bx + by * by
  const t = l2 ? Math.max(0, Math.min(1, (px * bx + py * by) / l2)) : 0
  return { d: Math.hypot(px - bx * t, py - by * t), t }
}
// snap p to polyline (array of {lat,lng}), searching from index `from` forward-ish. returns {idx, t, d}
export function snap(line, p, from = 0) {
  let best = { idx: from, t: 0, d: Infinity }
  const start = Math.max(0, from - 3)
  for (let i = start; i < line.length - 1; i++) {
    const r = segDist(p, line[i], line[i + 1])
    if (r.d < best.d) best = { idx: i, t: r.t, d: r.d }
  }
  if (best.d === Infinity && line.length) best = { idx: 0, t: 0, d: hav(p, line[0]) }
  return best
}
export const cumDist = (line) => { const c = [0]; for (let i = 1; i < line.length; i++) c.push(c[i - 1] + hav(line[i - 1], line[i])); return c }

const OSRM = { foot: 'routed-foot', bicycle: 'routed-bike' }
export async function fetchRoute(from, to, mode = 'boda', signal) {
  const prof = OSRM[mode] || 'routed-car'
  const url = `https://routing.openstreetmap.de/${prof}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&steps=true`
  try {
    const ctl = new AbortController()
    const to_ = setTimeout(() => ctl.abort(), 8000)
    signal?.addEventListener('abort', () => ctl.abort())
    const res = await fetch(url, { signal: ctl.signal }); clearTimeout(to_)
    const j = await res.json()
    const r = j.routes?.[0]
    if (!r) throw new Error('no route')
    const line = r.geometry.coordinates.map(([lng, lat]) => ({ lat, lng }))
    const cum = cumDist(line)
    const steps = []
    for (const leg of r.legs || []) for (const s of leg.steps || []) {
      const loc = s.maneuver.location
      const at = snap(line, { lat: loc[1], lng: loc[0] }, 0)
      steps.push({ idx: at.idx + (at.t > 0.5 ? 1 : 0), type: s.maneuver.type, modifier: s.maneuver.modifier, exit: s.maneuver.exit, name: s.name, dist: s.distance })
    }
    return { line, cum, steps, distance: r.distance, duration: r.duration, source: 'osrm' }
  } catch (e) {
    if (signal?.aborted) throw e
    const line = [from, to]
    const d = hav(from, to) * 1.3
    return { line, cum: cumDist(line), steps: [{ idx: 1, type: 'arrive', name: '', dist: d }], distance: d, duration: d / 7, source: 'fallback' }
  }
}
const DIR = { left: 'left', right: 'right', 'slight left': 'slightly left', 'slight right': 'slightly right', 'sharp left': 'sharp left', 'sharp right': 'sharp right', straight: 'straight', uturn: 'around (U-turn)' }
export function maneuverText(s) {
  if (!s) return ''
  const on = s.name ? ` onto ${s.name}` : ''
  const m = s.modifier
  switch (s.type) {
    case 'arrive': return 'Arrive at your destination'
    case 'depart': return `Head ${m || 'out'}${s.name ? ' on ' + s.name : ''}`
    case 'turn': return m === 'straight' ? `Continue straight${on}` : `Turn ${DIR[m] || m}${on}`
    case 'end of road': return `At the end of the road turn ${DIR[m] || m}${on}`
    case 'fork': return `Keep ${m && m.includes('left') ? 'left' : 'right'} at the fork${on}`
    case 'merge': return `Merge${on}`
    case 'roundabout': case 'rotary': return `At the roundabout take exit ${s.exit || ''}${on}`
    case 'exit roundabout': return `Exit the roundabout${on}`
    case 'on ramp': case 'off ramp': return `Take the ramp${on}`
    case 'new name': return `Continue${on}`
    default: return `${m ? 'Go ' + (DIR[m] || m) : 'Continue'}${on}`
  }
}
export function maneuverIcon(s) {
  if (!s) return '↑'
  if (s.type === 'arrive') return '⚑'
  if (s.type === 'roundabout' || s.type === 'rotary') return '⟳'
  const m = s.modifier || ''
  if (m === 'uturn') return '↶'
  if (m.includes('left')) return m.includes('slight') ? '↖' : '↰'
  if (m.includes('right')) return m.includes('slight') ? '↗' : '↱'
  return '↑'
}
export const gmapsLink = (p, mode) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=${mode === 'foot' ? 'walking' : mode === 'bicycle' ? 'bicycling' : ['boda'].includes(mode) ? 'two-wheeler' : 'driving'}`
export const wazeLink = (p) => `https://waze.com/ul?ll=${p.lat},${p.lng}&navigate=yes`
export const telLink = (p) => 'tel:+' + String(p || '').replace(/\D/g, '')
export const waLink = (p, text = '') => `https://wa.me/${String(p || '').replace(/\D/g, '')}${text ? '?text=' + encodeURIComponent(text) : ''}`

export function useInterval(fn, ms) {
  const ref = useRef(fn); ref.current = fn
  useEffect(() => { if (!ms) return; const t = setInterval(() => ref.current(), ms); return () => clearInterval(t) }, [ms])
}
