// Road routes from GET /route (server proxies OSRM; falls back to an approximate straight line flagged approximate:true).
import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import { haversine } from './geo'

const cache = new Map()
const r4 = (n) => Math.round(n * 1e4) / 1e4
const key = (a, b, m) => `${m}|${r4(a.lat)},${r4(a.lng)}|${r4(b.lat)},${r4(b.lng)}`
const straight = (from, to, mode, factor = 1.3, kmh = 20) => {
  const km = Math.max(0.1, +(haversine(from, to) * factor).toFixed(2))
  return { km, minutes: Math.max(1, Math.round((km / kmh) * 60)), approximate: true, source: 'client', geometry: { type: 'LineString', coordinates: [[from.lng, from.lat], [to.lng, to.lat]] }, steps: [] }
}
export async function fetchRoute(from, to, mode = 'boda') {
  if (from?.lat == null || to?.lat == null) return null
  const k = key(from, to, mode)
  const hit = cache.get(k)
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.v
  try {
    const v = await api.get('/route', { from: `${r4(from.lat)},${r4(from.lng)}`, to: `${r4(to.lat)},${r4(to.lng)}`, mode })
    if (cache.size > 200) cache.delete(cache.keys().next().value)
    cache.set(k, { at: Date.now(), v })
    return v
  } catch { return straight(from, to, mode) }
}
export const geomPoints = (g) => (g?.coordinates || []).map(([lng, lat]) => ({ lat, lng }))

// distance (km) from a point to the nearest vertex/segment of a polyline (equirectangular, fine at city scale)
export function distToLine(p, pts) {
  if (!pts?.length) return Infinity
  const kx = 111.32 * Math.cos((p.lat * Math.PI) / 180), ky = 110.57
  let best = Infinity
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[i + 1] || a
    const ax = (a.lng - p.lng) * kx, ay = (a.lat - p.lat) * ky, bx = (b.lng - p.lng) * kx, by = (b.lat - p.lat) * ky
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy
    const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy))
  }
  return best
}

/**
 * useRoute(from, to, mode, { follow }) -> { route, points, loading }
 * follow: `from` is a moving rider. Re-fetches when the rider is > 150 m off the current line (at most every 4 s),
 * otherwise only refreshes when the destination changes.
 */
export function useRoute(from, to, mode, { follow = false } = {}) {
  const [state, setState] = useState({ route: null, loading: false })
  const last = useRef({ at: 0, k: '' })
  const fromOk = from?.lat != null, toOk = to?.lat != null
  const toKey = toOk ? `${r4(to.lat)},${r4(to.lng)}` : ''
  const fromKey = fromOk ? `${r4(from.lat)},${r4(from.lng)}` : ''
  const staticKey = follow ? toKey + mode : fromKey + toKey + mode
  const routeRef = useRef(null)
  routeRef.current = state.route
  useEffect(() => {
    if (!fromOk || !toOk) return
    const cur = routeRef.current
    const sameTarget = last.current.k === staticKey
    if (follow && sameTarget && cur) {
      const dev = distToLine(from, geomPoints(cur.geometry))
      if (dev < 0.15 || Date.now() - last.current.at < 4000) return
    }
    let off = false
    last.current = { at: Date.now(), k: staticKey }
    setState((s) => ({ ...s, loading: true }))
    fetchRoute(from, to, mode).then((route) => { if (!off) setState({ route, loading: false }) })
    return () => { off = true }
  }, [follow ? fromKey : staticKey, staticKey]) // eslint-disable-line
  const points = state.route ? geomPoints(state.route.geometry) : null
  return { route: state.route, points, loading: state.loading }
}

// smoothed speed (km/h) from successive pings, clamped to [0.4x, 1.6x] of the mode default
export function nextSpeed(prev, ping, last, defKmh) {
  if (!last) return prev
  const dt = (ping.at - last.at) / 3600e3
  if (dt < 2 / 3600) return prev
  const v = haversine(last, ping) / dt
  if (!Number.isFinite(v)) return prev
  const clamped = Math.min(defKmh * 1.6, Math.max(defKmh * 0.4, v))
  return prev == null ? clamped : prev * 0.7 + clamped * 0.3
}
