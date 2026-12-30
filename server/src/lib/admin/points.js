// Shughuli Points: counters where parcels and laundry can be left or collected.
import { Router } from 'express'
import { z } from 'zod'
import { q, one } from '../../db.js'
import { wrap, parse, notFound, badRequest } from '../errors.js'
import { audit } from '../audit.js'
import { idParam } from './util.js'

const r = Router()
const body = z.object({
  name: z.string().trim().min(2, 'Name the Point').max(120), address: z.string().trim().max(200).nullable().optional(), hours: z.string().trim().max(80).nullable().optional(),
  areaId: z.string().max(40).nullable().optional(), lat: z.coerce.number().min(-5).max(6), lng: z.coerce.number().min(33).max(42),
  services: z.array(z.string().trim().min(1).max(30)).max(8).optional(), active: z.boolean().optional(),
})
const COLS = { name: 'name', address: 'address', hours: 'hours', areaId: 'area_id', lat: 'lat', lng: 'lng', services: 'services', active: 'active' }

r.get('/points', wrap(async (_req, res) => res.json({
  items: await q('select * from stations order by active desc, name'),
  candidates: await q(`select id, business_name as name, address, area_id, lat, lng, user_id from providers
     where status = 'approved' and type in ('shop','laundry') and lat is not null
       and not exists (select 1 from stations s where s.partner_user_id = providers.user_id) order by business_name limit 100`),
})))
r.post('/points', wrap(async (req, res) => {
  const { providerId, ...rest } = parse(body.partial().extend({ providerId: z.string().uuid().optional() }), req.body)
  let b = rest, partner = null
  if (providerId) {
    const p = await one('select business_name, address, area_id, lat, lng, user_id from providers where id = $1 and status = \'approved\' and lat is not null', [providerId])
    if (!p) throw notFound('That shop has no location yet')
    b = { name: p.businessName, address: p.address, areaId: p.areaId, lat: p.lat, lng: p.lng, services: ['Parcels', 'Laundry'], ...rest }
    partner = p.userId
  }
  const v = parse(body, b)
  const keys = Object.keys(v)
  const row = await one(`insert into stations(${keys.map((k) => COLS[k]).join(',')}, partner_user_id) values (${keys.map((_, i) => '$' + (i + 1)).join(',')}, $${keys.length + 1}) returning *`, [...keys.map((k) => v[k]), partner])
  await audit(req, 'point.create', 'station', row.id, { name: row.name })
  res.status(201).json(row)
}))
r.patch('/points/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id)
  const v = parse(body.partial(), req.body)
  const keys = Object.keys(v)
  if (!keys.length) throw badRequest('Nothing to change')
  const row = await one(`update stations set ${keys.map((k, i) => `${COLS[k]} = $${i + 1}`).join(', ')} where id = $${keys.length + 1} returning *`, [...keys.map((k) => v[k]), id])
  if (!row) throw notFound('Point not found')
  await audit(req, 'point.update', 'station', id, { fields: keys })
  res.json(row)
}))

export default r
