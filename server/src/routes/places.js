import { Router } from 'express'
import { z } from 'zod'
import { q } from '../db.js'
import { wrap, parse } from '../lib/errors.js'
import { getSettings } from '../settings.js'

export const mount = '/places'
const r = Router()
const like = (s) => '%' + s.replace(/[\\%_]/g, '\\$&') + '%'
const KINDS = ['estate', 'building', 'shop', 'school', 'hospital', 'church', 'market', 'stage', 'landmark', 'fuel', 'food', 'pharmacy', 'bank']

const osmCache = new Map()
async function nominatim(term, s) {
  const g = s.geocoding
  if (!g?.enabled || term.length < 3) return []
  const key = term.toLowerCase()
  const hit = osmCache.get(key)
  if (hit && Date.now() - hit.at < (g.cacheMinutes || 1440) * 60_000) return hit.rows
  try {
    const u = new URL('/search', g.baseUrl)
    u.search = new URLSearchParams({ q: term + ', Nakuru', format: 'jsonv2', limit: '6', countrycodes: 'ke', viewbox: g.viewbox, bounded: '1', addressdetails: '0' }).toString()
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 4000)
    let j
    try { const res = await fetch(u, { signal: ctl.signal, headers: { 'User-Agent': g.userAgent, 'Accept-Language': 'en' } }); if (!res.ok) throw new Error('nominatim ' + res.status); j = await res.json() } finally { clearTimeout(t) }
    const rows = (j || []).map((x) => ({ id: 'osm:' + x.place_id, source: 'osm', name: String(x.name || x.display_name || '').split(',')[0] || term, label: String(x.display_name || '').slice(0, 120), kind: 'landmark', areaId: null, lat: +x.lat, lng: +x.lon, approximate: false }))
    if (osmCache.size > 500) osmCache.delete(osmCache.keys().next().value)
    osmCache.set(key, { at: Date.now(), rows })
    return rows
  } catch { return [] }
}

// GET /places/search?q=&area=&kind=&parent=&limit= -> local places + approved providers (+ optional Nominatim)
r.get('/search', wrap(async (req, res) => {
  const f = parse(z.object({
    q: z.string().trim().max(80).default(''), area: z.string().max(60).optional(), kind: z.string().max(120).optional(), parent: z.string().max(80).optional(),
    providers: z.enum(['0', '1']).default('1'), limit: z.coerce.number().int().min(1).max(60).default(25),
  }), req.query)
  const kinds = f.kind ? f.kind.split(',').filter((k) => KINDS.includes(k)) : null
  const params = [f.q.toLowerCase(), f.q ? like(f.q) : null, f.area || null, kinds, f.parent || null, f.limit]
  const places = await q(
    `select p.id, 'place' as source, p.name, p.kind, p.area_id, a.name as area_name, p.parent_id, pp.name as parent_name, p.lat, p.lng, p.approximate,
            (select count(*)::int from places c where c.parent_id = p.id and c.active) as children
       from places p left join areas a on a.id = p.area_id left join places pp on pp.id = p.parent_id
      where p.active and ($2::text is null or p.name ilike $2) and ($3::text is null or p.area_id = $3)
        and ($4::text[] is null or p.kind = any($4)) and ($5::text is null or p.parent_id = $5 or p.id = $5)
      order by (lower(p.name) like $1 || '%') desc, (p.parent_id is null) desc, p.name limit $6`, params)
  let providers = []
  if (f.providers === '1' && f.q.length >= 2 && !f.parent) {
    providers = await q(
      `select p.id, 'provider' as source, p.business_name as name, 'shop' as kind, p.area_id, a.name as area_name, p.lat, p.lng, false as approximate, p.type as provider_type, p.address
         from providers p left join areas a on a.id = p.area_id
        where p.status = 'approved' and p.type <> 'rider' and p.lat is not null and p.business_name ilike $1 and ($2::text is null or p.area_id = $2)
        order by p.rating_avg desc limit 8`, [like(f.q), f.area || null])
  }
  const s = await getSettings()
  const osm = f.q.length >= 3 && places.length + providers.length < 5 ? await nominatim(f.q, s) : []
  res.json({ items: [...places, ...providers, ...osm], osm: osm.length > 0 })
}))

r.get('/:id', wrap(async (req, res) => {
  const rows = await q(`select p.*, a.name as area_name from places p left join areas a on a.id = p.area_id where p.id = $1 and p.active`, [req.params.id])
  if (!rows[0]) return res.status(404).json({ error: { code: 'not_found', message: 'Place not found' } })
  res.json({ ...rows[0], children: await q('select id, name, kind, lat, lng from places where parent_id = $1 and active order by name', [req.params.id]) })
}))
export default r
