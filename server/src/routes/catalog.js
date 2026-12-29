import { Router } from 'express'
import { z } from 'zod'
import { q, one } from '../db.js'
import { wrap, parse, notFound, invalid } from '../lib/errors.js'
import { sqlDistKm } from '../lib/geo.js'
import { quote, modesForKm, roadKmS, vehicleTable, modeFitsClass, weightClassOf } from '../lib/pricing.js'
import { getRoadKm } from '../lib/routing.js'
import { resolveWhen } from '../lib/schedule.js'
import { getSettings } from '../settings.js'
import { config } from '../config.js'

export const mount = '/'
const r = Router()

// ---- public config ----
r.get('/config', wrap(async (_req, res) => {
  const s = await getSettings()
  res.json({
    app: s.app, modes: s.modes, pricing: s.pricing, flags: s.flags, speeds: s.speeds,
    commission: s.commission, tiers: s.tiers, payouts: s.payouts,
    orders: { serviceStart: s.orders.serviceStart, serviceEnd: s.orders.serviceEnd, minLeadMinutes: s.orders.minLeadMinutes, minWindowMinutes: s.orders.minWindowMinutes, maxDaysAhead: s.orders.maxDaysAhead, maxCashOrder: s.orders.maxCashOrder, dispatchRadiusKm: s.orders.dispatchRadiusKm, cancelWindowMinutes: s.orders.cancelWindowMinutes, laundryPrepHours: s.orders.laundryPrepHours, expressMultiplier: s.orders.expressMultiplier },
    support: { phone: s.app.supportPhone, whatsapp: s.app.whatsapp, email: s.app.email },
    vapidPublicKey: config.vapid.publicKey || null,
    mpesaMode: config.mpesa.mode,
  })
}))

r.get('/areas', wrap(async (_req, res) => {
  res.json(await q('select id, name, zone, lat, lng from areas where active order by sort, name'))
}))

r.get('/categories', wrap(async (_req, res) => {
  res.json(await q('select id, name, name_sw, emoji, kind, flow_type, default_mode, provider_types from categories where active order by sort, name'))
}))

// ---- providers ----
const PUBLIC_COLS = `p.id, p.type, p.business_name, p.description, p.categories, p.area_id, p.address, p.landmark, p.lat, p.lng,
  p.logo_url, p.cover_url, p.verified, p.online, p.accepting_orders, p.rating_avg as rating, p.rating_count, p.jobs_done,
  p.from_price, p.tier, p.hours, p.service_radius_km`
const like = (s) => '%' + s.replace(/[\\%_]/g, '\\$&') + '%'

r.get('/providers', wrap(async (req, res) => {
  const f = parse(z.object({
    cat: z.string().max(60).optional(), area: z.string().max(60).optional(), q: z.string().trim().max(80).optional(),
    lat: z.coerce.number().min(-90).max(90).optional(), lng: z.coerce.number().min(-180).max(180).optional(),
    sort: z.enum(['near', 'rating', 'new']).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20), offset: z.coerce.number().int().min(0).max(10000).default(0),
  }), req.query)
  const where = [`p.status = 'approved'`, `p.type <> 'rider'`]
  const params = []
  const add = (v) => (params.push(v), '$' + params.length)
  if (f.cat) where.push(`$${params.push(f.cat)} = any(p.categories)`)
  if (f.area) where.push(`p.area_id = ${add(f.area)}`)
  if (f.q) { const p = add(like(f.q)); where.push(`(p.business_name ilike ${p} or p.description ilike ${p})`) }
  const hasPos = f.lat != null && f.lng != null
  const la = hasPos ? add(f.lat) : null, ln = hasPos ? add(f.lng) : null
  const dist = hasPos ? `case when p.lat is null or p.lng is null then null else round((${sqlDistKm('p.lat', 'p.lng', la + '::float8', ln + '::float8')})::numeric, 1) end` : 'null'
  const sort = f.sort || (hasPos ? 'near' : 'rating')
  const order = sort === 'near' && hasPos ? 'distance_km asc nulls last, p.rating_avg desc'
    : sort === 'new' ? 'p.approved_at desc nulls last, p.created_at desc' : 'p.rating_avg desc, p.rating_count desc, p.jobs_done desc'
  const lim = add(f.limit), off = add(f.offset)
  const rows = await q(
    `select ${PUBLIC_COLS}, ${dist} as distance_km from providers p where ${where.join(' and ')} order by ${order}, p.id limit ${lim} offset ${off}`, params)
  res.json(rows)
}))

const itemShape = (i) => ({ id: i.id, categoryId: i.categoryId, group: i.groupName, name: i.name, unit: i.unit, price: i.price, description: i.description, imageUrl: i.imageUrl, media: i.media || [], featured: i.featured })

r.get('/providers/:id', wrap(async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) throw notFound('Provider not found')
  const p = await one(`select ${PUBLIC_COLS}, p.phone, p.whatsapp, p.gallery, p.details, p.status, p.user_id from providers p where p.id = $1`, [req.params.id])
  const mine = p && req.user && (req.user.id === p.userId || req.user.roles.includes('admin'))
  if (!p || (p.status !== 'approved' && !mine)) throw notFound('Provider not found')
  const items = await q('select * from provider_items where provider_id = $1 and available order by sort, group_name nulls last, name', [p.id])
  const groups = []
  for (const i of items) {
    const name = i.groupName || 'Other'
    let g = groups.find((x) => x.group === name)
    if (!g) groups.push((g = { group: name, items: [] }))
    g.items.push(itemShape(i))
  }
  const { userId, ...pub } = p
  res.json({ ...pub, items: groups })
}))

r.get('/providers/:id/reviews', wrap(async (req, res) => {
  const f = parse(z.object({ limit: z.coerce.number().int().min(1).max(50).default(20), offset: z.coerce.number().int().min(0).default(0) }), req.query)
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) throw notFound('Provider not found')
  const p = await one(`select id, rating_avg as rating, rating_count from providers where id = $1 and status = 'approved'`, [req.params.id])
  if (!p) throw notFound('Provider not found')
  const items = await q(
    `select rv.id, rv.rating, rv.comment, rv.reply, rv.replied_at, rv.created_at, split_part(u.name, ' ', 1) as author
       from reviews rv join users u on u.id = rv.author_id
      where rv.provider_id = $1 and rv.status = 'visible' order by rv.created_at desc limit $2 offset $3`, [p.id, f.limit, f.offset])
  res.json({ rating: p.rating, count: p.ratingCount, items })
}))

r.get('/search', wrap(async (req, res) => {
  const { q: term } = parse(z.object({ q: z.string().trim().min(2, 'Type at least 2 letters').max(80) }), req.query)
  const p = like(term)
  const providers = await q(
    `select ${PUBLIC_COLS} from providers p where p.status = 'approved' and p.type <> 'rider'
       and (p.business_name ilike $1 or p.description ilike $1 or exists (select 1 from unnest(p.categories) c where c ilike $1))
     order by p.rating_avg desc, p.jobs_done desc limit 20`, [p])
  const items = await q(
    `select i.id, i.name, i.unit, i.price, i.group_name, i.image_url, i.category_id, p.id as provider_id, p.business_name as provider_name, p.logo_url as provider_logo
       from provider_items i join providers p on p.id = i.provider_id
      where i.available and p.status = 'approved' and p.type <> 'rider' and (i.name ilike $1 or i.description ilike $1)
      order by i.sales_count desc, i.name limit 30`, [p])
  res.json({ providers, items })
}))

r.get('/stations', wrap(async (req, res) => {
  const area = typeof req.query.area === 'string' ? req.query.area : null
  res.json(await q(
    `select id, name, area_id, address, lat, lng, type, hours, services from stations where active and ($1::text is null or area_id = $1) order by name`, [area]))
}))

// ---- server-authoritative quote ----
const pt = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) })
const quoteSchema = z.object({
  catId: z.string().min(1).max(60), mode: z.string().min(1).max(30), // mode may be 'auto' (server recommends)
  itemCount: z.coerce.number().int().min(0).max(999).default(0),
  from: pt.optional(), to: pt,
  itemsTotal: z.coerce.number().int().min(0).max(5_000_000).default(0),
  rush: z.boolean().default(false),
  laundry: z.object({ speed: z.enum(['standard', 'express']).default('standard') }).passthrough().optional(),
  providerId: z.string().uuid().optional(),
  stops: z.array(pt).min(2).max(6).optional(),
  when: z.object({ day: z.string().max(12), date: z.string().max(10).optional(), from: z.string().max(5).optional(), to: z.string().max(5).optional(), slot: z.string().max(30).optional() }).optional(),
})

r.post('/quote', wrap(async (req, res) => {
  const b = parse(quoteSchema, req.body)
  const s = await getSettings()
  const cat = await one('select id, kind from categories where id = $1 and active', [b.catId])
  if (!cat) throw invalid('Unknown category', { catId: 'Unknown category' })
  if (b.mode !== 'auto' && !s.modes[b.mode]) throw invalid('Unknown travel mode', { mode: 'Unknown mode' })
  let provider = null
  if (b.providerId) {
    provider = await one(`select id, lat, lng from providers where id = $1 and status = 'approved'`, [b.providerId])
    if (!provider) throw invalid('Unknown provider', { providerId: 'Provider not available' })
  }
  let from = b.from
  if (cat.kind === 'service') {
    if (!provider || provider.lat == null) throw invalid('Pick a provider to get a service quote', { providerId: 'Required for this category' })
    from = { lat: provider.lat, lng: provider.lng }
  } else if (b.stops) from = b.stops[0]
  else if (!from) throw invalid('Where from?', { from: 'Required' })
  if (b.stops) b.to = b.stops[b.stops.length - 1]
  // price the hour the errand will actually run, not the hour it was booked
  const when = b.when ? resolveWhen(b.when, s) : null
  const now = when?.fromAt || new Date()

  // real road distance when the routing service answers (cached, and remembered so POST /orders prices the same km)
  const path = b.stops || [from, b.to]
  let km = 0, approximate = false
  for (let i = 1; i < path.length; i++) {
    const leg = await getRoadKm(path[i - 1], path[i], s)
    approximate ||= !!leg.approximate
    km += leg.approximate ? roadKmS(path[i - 1], path[i], s) : leg.km
  }
  km = Math.max(0.3, +km.toFixed(1))
  const rd = { approximate }
  const stops = b.stops?.length || 0
  const items = { count: b.itemCount, catId: cat.id }
  let itemsTotal = b.itemsTotal
  const express = b.laundry?.speed === 'express'
  if (express) itemsTotal = Math.round(itemsTotal * s.orders.expressMultiplier)
  const base = cat.kind === 'service'
    ? { kind: 'service', servicePrice: itemsTotal, budget: 0 }
    : cat.id === 'laundry' ? { kind: 'errand', servicePrice: itemsTotal, budget: 0 } : { kind: 'errand', servicePrice: 0, budget: itemsTotal }
  const prov = provider && { lat: provider.lat, lng: provider.lng }
  const defMode = (await one('select default_mode from categories where id = $1', [cat.id]))?.defaultMode
  const table = vehicleTable({ ...base, from, to: b.to, provider: prov, rush: b.rush, km, items, catDefaultMode: defMode, now, stops }, s)
  let mode = b.mode
  if (mode === 'auto') mode = table.recommendedMode || (cat.kind === 'service' ? defMode || 'boda' : null)
  if (!mode || !s.modes[mode]) {
    throw invalid(`No vehicle can carry this ${km} km trip`, { mode: 'Too far', availableModes: '' })
  }
  if (cat.kind !== 'service' && km > s.modes[mode].maxKm) {
    throw invalid(`${s.modes[mode].label} only covers up to ${s.modes[mode].maxKm} km`, { mode: `Too far for ${s.modes[mode].label}`, availableModes: modesForKm(km, s).map((m) => m.id).join(',') })
  }
  if (cat.kind !== 'service' && !modeFitsClass(mode, table.weightClass, s)) {
    throw invalid(`${s.modes[mode].label} cannot carry a ${table.weightClass} load`, { mode: 'Too heavy for this vehicle', availableModes: table.vehicles.filter((v) => v.ok).map((v) => v.mode).join(',') })
  }
  const out = quote({ ...base, mode, from, to: b.to, provider: prov, rush: b.rush, km, items, now, stops }, s)
  // is a rider already close to the pickup? (helps the customer decide between ASAP and a booked time)
  let riders = null
  if (cat.kind !== 'service' && from) {
    const d = sqlDistKm('last_lat', 'last_lng', '$1::float8', '$2::float8')
    const row = await one(`select count(*) filter (where ${d} <= $3)::int as within, min(${d}) as nearest from providers
      where type in ('rider','mover') and status = 'approved' and online and last_lat is not null and last_ping_at > now() - interval '30 minutes'`, [from.lat, from.lng, s.orders.dispatchRadiusKm])
    riders = { within: row.within, radiusKm: s.orders.dispatchRadiusKm, nearestKm: row.nearest == null ? null : +Number(row.nearest).toFixed(1) }
  }
  res.json({
    riders, ...out, mode, rush: b.rush, express, itemsTotal, availableModes: modesForKm(out.km, s).map((m) => m.id),
    vehicles: table.vehicles, recommendedMode: table.recommendedMode, recommendedReason: table.recommendedReason,
    approximate: rd.approximate, distanceSource: rd.approximate ? 'estimate' : 'road',
  })
}))

export default r
