import { Router } from 'express'
import { z } from 'zod'
import { q, one, tx } from '../db.js'
import { wrap, parse, notFound, forbidden, invalid } from '../lib/errors.js'
import { requireAuth, requireAdmin } from '../middleware/auth.js'
import { getMyProvider } from '../lib/orderFlow.js'
import { audit } from '../lib/audit.js'

// Extra endpoints: product discovery (top / new), provider self-service helpers, admin item featuring.
export const mount = '/'
const r = Router()
const uuid = (v) => /^[0-9a-f-]{36}$/i.test(v)

// GET /products?sort=top|new|featured&cat=laundry&limit=12  -> items from open, approved providers
r.get('/products', wrap(async (req, res) => {
  const f = parse(z.object({
    sort: z.enum(['top', 'new', 'featured']).default('top'), cat: z.string().max(60).optional(),
    limit: z.coerce.number().int().min(1).max(40).default(12),
    offset: z.coerce.number().int().min(0).max(2000).default(0),
  }), req.query)
  const params = []
  const where = [`p.status = 'approved'`, `p.accepting_orders`, `i.available`, `i.price is not null`]
  if (f.cat) { params.push(f.cat); where.push(`(i.category_id = $${params.length} or $${params.length} = any(p.categories))`) }
  if (f.sort === 'featured') where.push('i.featured')
  const order = f.sort === 'new' ? 'i.created_at desc' : f.sort === 'featured' ? 'i.featured desc, i.sales_count desc' : 'i.featured desc, i.sales_count desc, p.rating_avg desc'
  params.push(f.limit, f.offset)
  res.json(await q(
    `select i.id, i.name, i.unit, i.price, i.description, i.image_url, i.featured, i.sales_count, i.created_at, i.category_id,
            p.id as provider_id, p.business_name as provider_name, p.logo_url as provider_logo, p.rating_avg as provider_rating
       from provider_items i join providers p on p.id = i.provider_id
      where ${where.join(' and ')} order by ${order}, i.id limit $${params.length - 1} offset $${params.length}`, params))
}))

// ---- provider self-service (the signed-in user's own business) ----
const mine = wrap(async (req, _res, next) => {
  const p = await getMyProvider(req.user.id)
  if (!p) throw forbidden('You do not have a provider profile yet')
  req.myProvider = p
  next()
})

// GET /provider/posts -> my own posts (any status)
r.get('/provider/posts', requireAuth, mine, wrap(async (req, res) => {
  res.json(await q(`select id, type, text, media_url, poster_url, offer_price, status, likes_count, comments_count, views_count, pinned, created_at
                      from posts where provider_id = $1 order by created_at desc limit 100`, [req.myProvider.id]))
}))

// GET /provider/reviews + POST /provider/reviews/:id/reply {reply}
r.get('/provider/reviews', requireAuth, mine, wrap(async (req, res) => {
  res.json(await q(
    `select rv.id, rv.rating, rv.comment, rv.reply, rv.replied_at, rv.created_at, rv.order_id, u.name as author
       from reviews rv join users u on u.id = rv.author_id
      where rv.provider_id = $1 and rv.status = 'visible' order by rv.created_at desc limit 100`, [req.myProvider.id]))
}))
r.post('/provider/reviews/:id/reply', requireAuth, mine, wrap(async (req, res) => {
  if (!uuid(req.params.id)) throw notFound('Review not found')
  const b = parse(z.object({ reply: z.string().trim().min(1).max(500) }), req.body)
  const row = await one(`update reviews set reply = $1, replied_at = now() where id = $2 and provider_id = $3 returning id, reply, replied_at`, [b.reply, req.params.id, req.myProvider.id])
  if (!row) throw notFound('Review not found')
  res.json(row)
}))

// POST /provider/items-bulk {items:[{name, price, unit, groupName, categoryId}]} (max 100, one transaction)
const bulkItem = z.object({
  name: z.string().trim().min(1).max(160), price: z.coerce.number().int().min(0).max(5_000_000).nullable().optional(),
  unit: z.string().trim().max(40).nullable().optional(), groupName: z.string().trim().max(80).nullable().optional(), categoryId: z.string().max(60).nullable().optional(),
})
r.post('/provider/items-bulk', requireAuth, mine, wrap(async (req, res) => {
  if (['rider', 'mover'].includes(req.myProvider.type)) throw forbidden('Riders do not have a catalogue')
  const b = parse(z.object({ items: z.array(bulkItem).min(1).max(100) }), req.body)
  const n = (await one('select count(*)::int as n from provider_items where provider_id = $1', [req.myProvider.id])).n
  if (n + b.items.length > 500) throw invalid('Item limit is 500 per business', { items: 'Too many items' })
  const out = await tx(async (t) => {
    const rows = []
    for (const it of b.items) {
      rows.push(await t.one(
        `insert into provider_items(provider_id, category_id, group_name, name, unit, price) values ($1,$2,$3,$4,$5,$6) returning id, name, price`,
        [req.myProvider.id, it.categoryId || null, it.groupName || null, it.name, it.unit || null, it.price ?? null]))
    }
    await t.one(`update providers set from_price = (select min(price) from provider_items where provider_id = $1 and available and price is not null) where id = $1 returning id`, [req.myProvider.id])
    return rows
  })
  res.status(201).json({ created: out.length, items: out })
}))

// ---- admin: item featuring (top products) ----
r.get('/admin/items', requireAdmin, wrap(async (req, res) => {
  const f = parse(z.object({ q: z.string().trim().max(80).optional(), featured: z.enum(['1']).optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }), req.query)
  const params = []; const where = ['true']
  if (f.q) { params.push('%' + f.q.replace(/[\\%_]/g, '\\$&') + '%'); where.push(`(i.name ilike $${params.length} or p.business_name ilike $${params.length})`) }
  if (f.featured) where.push('i.featured')
  params.push(f.limit)
  res.json(await q(`select i.id, i.name, i.price, i.unit, i.featured, i.available, i.sales_count, p.id as provider_id, p.business_name as provider_name
                      from provider_items i join providers p on p.id = i.provider_id where ${where.join(' and ')} order by i.featured desc, i.sales_count desc limit $${params.length}`, params))
}))
r.patch('/admin/items/:id', requireAdmin, wrap(async (req, res) => {
  if (!uuid(req.params.id)) throw notFound('Item not found')
  const b = parse(z.object({ featured: z.boolean() }), req.body)
  const row = await one('update provider_items set featured = $1, updated_at = now() where id = $2 returning id, name, featured', [b.featured, req.params.id])
  if (!row) throw notFound('Item not found')
  await audit(req, b.featured ? 'item.feature' : 'item.unfeature', 'item', row.id, { name: row.name })
  res.json(row)
}))

export default r
