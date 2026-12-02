import { Router } from 'express'
import { z } from 'zod'
import { q, exec } from '../db.js'
import { wrap, parse } from '../lib/errors.js'

export const mount = '/banners'
const r = Router()

// API placements map onto DB placements ('home' = hero + mid strip).
const PLACEMENTS = { home: ['home_hero', 'home_mid'], explore: ['explore'], feed: ['feed'], checkout: ['checkout'] }

r.get('/', wrap(async (req, res) => {
  const f = parse(z.object({ placement: z.enum(['home', 'explore', 'feed', 'checkout']).default('home'), area: z.string().max(40).optional(), cat: z.string().max(40).optional() }), req.query)
  const params = [PLACEMENTS[f.placement]]
  const where = [`status = 'active'`, `placement = any($1)`, `(starts_at is null or starts_at <= now())`, `(ends_at is null or ends_at > now())`]
  if (f.area) { params.push(f.area); where.push(`(cardinality(area_ids) = 0 or $${params.length} = any(area_ids))`) }
  if (f.cat) { params.push(f.cat); where.push(`(cardinality(category_ids) = 0 or $${params.length} = any(category_ids))`) }
  const items = await q(
    `select id, title, subtitle, image_url, bg, cta_label, link_url, placement, provider_id, sort from banners where ${where.join(' and ')} order by sort, created_at desc limit 20`, params)
  res.json({ items })
}))

const stat = (col) => wrap(async (req, res) => {
  const id = parse(z.string().uuid(), req.params.id)
  await exec(
    `insert into banner_stats(banner_id, day, ${col}) select id, current_date, 1 from banners where id = $1
     on conflict (banner_id, day) do update set ${col} = banner_stats.${col} + 1`, [id])
  res.json({ ok: true })
})
r.post('/:id/impression', stat('impressions'))
r.post('/:id/click', stat('clicks'))

export default r
