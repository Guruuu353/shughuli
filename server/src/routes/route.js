import { Router } from 'express'
import { z } from 'zod'
import { wrap, parse, invalid } from '../lib/errors.js'
import { getSettings } from '../settings.js'
import { getRoute } from '../lib/routing.js'

export const mount = '/route'
const r = Router()
const ll = (v) => {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(String(v || ''))
  if (!m) return null
  const lat = +m[1], lng = +m[2]
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null
}
// GET /route?from=lat,lng&to=lat,lng&mode=boda -> {km, minutes, geometry (GeoJSON LineString), steps[], approximate}
r.get('/', wrap(async (req, res) => {
  const f = parse(z.object({ from: z.string().max(40), to: z.string().max(40), mode: z.string().max(20).default('boda') }), req.query)
  const from = ll(f.from), to = ll(f.to)
  if (!from || !to) throw invalid('from and to must be "lat,lng"', { from: 'lat,lng', to: 'lat,lng' })
  const s = await getSettings()
  const mode = s.modes[f.mode] ? f.mode : 'boda'
  res.set('Cache-Control', 'public, max-age=60')
  res.json({ ...(await getRoute(from, to, mode, s)), mode })
}))
export default r
