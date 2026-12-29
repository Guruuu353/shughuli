import { Router } from 'express'
import { z } from 'zod'
import { q, one } from '../db.js'
import { wrap, parse, notFound, forbidden } from '../lib/errors.js'
import { requireAuth } from '../middleware/auth.js'
import { audit } from '../lib/audit.js'

export const mount = '/marketing'
const r = Router()
r.use(requireAuth)

const myProvider = async (req) => {
  const p = await one(`select id, type, categories, business_name, logo_url, phone, whatsapp, area_id, status from providers where user_id = $1`, [req.user.id])
  if (!p) throw forbidden('This area is for shops and service providers')
  return p
}

// Data the Marketing Studio needs to build a shop's posters: name, logo, contact, top items with prices.
r.get('/shop-kit', wrap(async (req, res) => {
  const p = await myProvider(req)
  const items = await q(`select id, name, price, unit, image_url from provider_items where provider_id = $1 and available order by (image_url is not null) desc, featured desc, sales_count desc, sort, name limit 60`, [p.id])
  res.json({ provider: { id: p.id, type: p.type, categories: p.categories || [], name: p.businessName, logoUrl: p.logoUrl, phone: p.phone || p.whatsapp || '', status: p.status }, topItems: items, link: `/p/${p.id}?ref=shop` })
}))

// provider_items.media: [{type:'image'|'gif'|'video', url, poster?}] max 6. (provider.js item CRUD does not touch this column.)
const mediaSchema = z.array(z.object({
  type: z.enum(['image', 'gif', 'video']), url: z.string().trim().max(500).regex(/^(https?:\/\/|\/)/, 'Must be an uploaded file URL'),
  poster: z.string().trim().max(500).nullable().optional(),
}).strict()).max(6, 'At most 6 photos or videos per item')

r.put('/items/:id/media', wrap(async (req, res) => {
  const p = await myProvider(req)
  const id = parse(z.string().uuid(), req.params.id)
  const b = parse(z.object({ media: mediaSchema }), req.body)
  const media = b.media.map((m) => ({ type: m.type, url: m.url, poster: m.poster || null }))
  const row = await one(`update provider_items set media = $3::jsonb, updated_at = now() where id = $1 and provider_id = $2 returning id, media`, [id, p.id, JSON.stringify(media)])
  if (!row) throw notFound('Item not found')
  await audit(req, 'item.media', 'item', id, { count: media.length })
  res.json(row)
}))

export default r
