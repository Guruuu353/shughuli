// Road routing via OSRM (settings group `routing`). Cached in memory, 4s timeout, falls back to haversine * roadFactor.
import { haversine } from './geo.js'
import { getSettings } from '../settings.js'

const cache = new Map() // key -> { at, value }
const inflight = new Map()
const MAX = 2000
const r5 = (n) => Math.round(n * 1e4) / 1e4

export const speedFor = (s, mode) => Number(s.speeds?.kmh?.[mode]) || Number(s.modes?.[mode]?.speed) || 20

function approx(from, to, mode, s) {
  const km = Math.max(0.1, +(haversine(from, to) * (s.pricing.roadFactor || 1.3)).toFixed(2))
  const minutes = Math.max(1, Math.round((km / speedFor(s, mode)) * 60))
  return {
    km, minutes, approximate: true, source: 'estimate',
    geometry: { type: 'LineString', coordinates: [[from.lng, from.lat], [to.lng, to.lat]] }, steps: [],
  }
}

/** getRoute({lat,lng}, {lat,lng}, mode) -> {km, minutes, geometry, steps[], approximate, source} (never throws) */
export async function getRoute(from, to, mode = 'boda', s = null) {
  s ||= await getSettings()
  const cfg = s.routing || {}
  const profile = cfg.profiles?.[mode] || 'routed-car'
  const key = `${profile}|${r5(from.lat)},${r5(from.lng)}|${r5(to.lat)},${r5(to.lng)}`
  const ttl = (cfg.cacheMinutes ?? 10) * 60_000
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < ttl) return hit.value
  if (!cfg.enabled || !cfg.baseUrl) return approx(from, to, mode, s)
  if (inflight.has(key)) return inflight.get(key)
  const p = (async () => {
    try {
      const url = `${cfg.baseUrl.replace(/\/$/, '')}/${profile}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&steps=true`
      const ctl = new AbortController()
      const t = setTimeout(() => ctl.abort(), cfg.timeoutMs || 4000)
      let j
      try { const res = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'Shughuli/1.0' } }); if (!res.ok) throw new Error('osrm ' + res.status); j = await res.json() } finally { clearTimeout(t) }
      const rt = j?.routes?.[0]
      if (j?.code !== 'Ok' || !rt?.geometry?.coordinates?.length) throw new Error('no route')
      const km = Math.max(0.1, +(rt.distance / 1000).toFixed(2))
      // OSRM durations are for the profile's own speeds (public "car" for everything); use our urban average speed instead
      const minutes = Math.max(1, Math.round((km / speedFor(s, mode)) * 60))
      const steps = (rt.legs?.[0]?.steps || []).filter((x) => x.distance > 0).slice(0, 40).map((x) => ({
        text: [x.maneuver?.type, x.maneuver?.modifier, x.name ? 'onto ' + x.name : ''].filter(Boolean).join(' '), km: +(x.distance / 1000).toFixed(2),
      }))
      const value = { km, minutes, geometry: rt.geometry, steps, approximate: false, source: 'osrm' }
      if (cache.size > MAX) cache.delete(cache.keys().next().value)
      cache.set(key, { at: Date.now(), value })
      return value
    } catch {
      const value = approx(from, to, mode, s)
      if (cache.size > MAX) cache.delete(cache.keys().next().value)
      cache.set(key, { at: Date.now() - Math.max(0, ttl - 30_000), value }) // failures are retried after 30s
      return value
    } finally { inflight.delete(key) }
  })()
  inflight.set(key, p)
  return p
}
export const _clearRouteCache = () => cache.clear()

// ---- canonical road distance per coordinate pair (profile independent, car network) so quote() and order creation agree ----
const pairs = new Map()
const pk = (a, b) => `${r5(a.lat)},${r5(a.lng)}|${r5(b.lat)},${r5(b.lng)}`
/** Road km for pricing: from OSRM when reachable, else undefined. Remembers the value for peekRoadKm(). */
export async function getRoadKm(from, to, s = null) {
  s ||= await getSettings()
  const rt = await getRoute(from, to, 'boda', s)
  if (rt.approximate) return { km: rt.km, approximate: true }
  pairs.set(pk(from, to), { at: Date.now(), km: rt.km })
  if (pairs.size > 4000) pairs.delete(pairs.keys().next().value)
  return { km: rt.km, approximate: false }
}
export const peekRoadKm = (from, to) => {
  const h = pairs.get(pk(from, to))
  return h && Date.now() - h.at < 30 * 60_000 ? h.km : null
}
