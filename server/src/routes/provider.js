import { Router } from 'express'
import { z } from 'zod'
import { q, one, tx, update } from '../db.js'
import { wrap, parse, notFound, invalid, conflict, forbidden } from '../lib/errors.js'
import { requireAuth } from '../middleware/auth.js'
import { getSettings } from '../settings.js'
import { normalizePhone } from '../lib/phone.js'
import { audit } from '../lib/audit.js'
import { notify } from '../lib/notify.js'
import { rt } from '../lib/realtime.js'
import {
  listOrders, loadOrder, orderEvents, shapeOrder, viewerOf, getMyProvider, providerAccept, providerReject, providerReady, providerStart, serviceComplete,
} from '../lib/orderFlow.js'
import { providerOrder } from './orders.js'
import { confirmShopPayment, validatePaymentProfile } from '../lib/payflow.js'
import { cleanVehicles, activeFrom, legacyToList } from '../lib/vehicles.js'

export const mount = '/provider'
const r = Router()
r.use(requireAuth)

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM')
const hoursSchema = z.record(z.enum(DAYS), z.object({ open: hhmm.optional(), close: hhmm.optional(), closed: z.boolean().optional() }))
const num = (min, max) => z.coerce.number().min(min).max(max)
const str = (n) => z.string().trim().max(n)
const DOC_KINDS = ['idFront', 'idBack', 'selfie', 'permit', 'licence', 'logbook', 'insurance', 'certificate', 'goodConduct', 'other']
const docSchema = z.object({ kind: z.enum(DOC_KINDS), url: str(500).min(1), number: str(60).optional(), note: str(200).optional() })
const vehicleSchema = z.object({
  modes: z.array(z.string().max(30)).max(8).default([]), plate: str(20).optional(), makeModel: str(80).optional(), color: str(30).optional(),
  capacityKg: num(0, 100000).optional(), licenceNo: str(40).optional(),
}).passthrough()
const vehicleItem = z.object({ id: z.string().max(40).optional(), mode: str(20), plate: str(20).optional(), makeModel: str(80).optional(), color: str(30).optional(), licenceNo: str(40).optional(),
  insuranceExpiry: str(10).optional().nullable(), capacityKg: z.union([z.coerce.number(), z.literal('')]).optional().nullable(), photoUrl: str(500).optional().nullable() })
const profileFields = {
  businessName: str(120).min(2), description: str(1000).optional(), phone: str(20).optional(), whatsapp: str(20).optional(), email: z.string().trim().email().max(120).optional(),
  categories: z.array(z.string().max(60)).max(30), areaId: str(60).optional(), address: str(200).optional(), landmark: str(200).optional(),
  lat: num(-90, 90).optional(), lng: num(-180, 180).optional(), serviceRadiusKm: num(0.5, 200).optional(),
  hours: hoursSchema, logoUrl: str(500).optional(), coverUrl: str(500).optional(), gallery: z.array(str(500)).max(12),
  vehicle: vehicleSchema, documents: z.record(z.string().max(60), z.union([z.string().max(500), z.number(), z.boolean(), z.null()])),
  vehicles: z.array(vehicleItem).max(10), payment: z.any(),
  details: z.record(z.string().max(60), z.any()), payout: z.object({ method: z.enum(['mpesa']).default('mpesa'), phone: str(20), accountName: str(100).optional() }),
}
const TYPES = ['shop', 'laundry', 'service', 'rider', 'mover']
const MOVER_MODES = ['pickup', 'canter', 'tuktuk', 'mkokoteni']
const RIDER_MODES = ['foot', 'bicycle', 'boda', 'tuktuk']

const applySchema = z.object({
  type: z.enum(TYPES), ...profileFields,
  categories: profileFields.categories.default([]), gallery: profileFields.gallery.default([]), details: profileFields.details.default({}),
  documents: profileFields.documents.default({}), docs: z.array(docSchema).max(15).default([]),
  vehicle: vehicleSchema.optional(), vehicles: vehicleItem.array().max(10).optional(), payment: z.any().optional(), hours: hoursSchema.optional(), payout: profileFields.payout.optional(),
  acceptTerms: z.literal(true, { errorMap: () => ({ message: 'You must accept the agreement to apply' }) }),
}).passthrough()
const APPLY_KEYS = new Set([...Object.keys(applySchema.shape)])

function validateTyped(b, s) {
  const f = {}
  const need = (key, ok, msg) => { if (!ok) f[key] = msg }
  const docKinds = new Set(b.docs.map((d) => d.kind))
  if (['shop', 'laundry', 'service'].includes(b.type)) {
    need('areaId', b.areaId, 'Choose your area')
    need('address', b.address, 'Enter your address')
    need('lat', b.lat != null && b.lng != null, 'Pin your location on the map')
    if (b.type === 'service') need('categories', b.categories.length > 0, 'Pick the services you offer')
    if (b.type === 'laundry') b.categories = b.categories.length ? b.categories : ['laundry']
    need('documents.idNumber', b.documents.idNumber || b.documents.permitNo || docKinds.has('permit'), 'Provide an ID/business permit number')
  } else {
    const allowed = b.type === 'mover' ? MOVER_MODES : RIDER_MODES
    const modes = b.vehicle?.modes || []
    need('vehicle.modes', modes.length > 0 && modes.every((m) => allowed.includes(m) && s.modes[m]), `Choose from: ${allowed.join(', ')}`)
    need('documents.idNumber', b.documents.idNumber, 'National ID number is required')
    const motor = modes.some((m) => ['boda', 'tuktuk', 'pickup', 'canter'].includes(m))
    if (motor) { need('vehicle.plate', b.vehicle?.plate, 'Number plate is required'); need('vehicle.licenceNo', b.vehicle?.licenceNo || b.documents.licenceNo, 'Driving licence number is required') }
    if (b.type === 'mover') need('vehicle.capacityKg', b.vehicle?.capacityKg > 0, 'Load capacity (kg) is required')
    need('docs', docKinds.has('idFront') && docKinds.has('selfie'), 'Upload your ID (front) and a selfie')
    b.categories = b.type === 'mover' ? ['moving'] : b.categories
  }
  if (Object.keys(f).length) throw invalid('Please complete your application', f)
}

r.post('/apply', wrap(async (req, res) => {
  const b = parse(applySchema, req.body)
  const s = await getSettings()
  const isRider = ['rider', 'mover'].includes(b.type)
  let vehicles = []
  if (isRider && b.vehicles?.length) {
    vehicles = cleanVehicles(b.vehicles, b.type, s)
    b.vehicle = { ...(b.vehicle || {}), ...activeFrom(vehicles[0]) }
  }
  validateTyped(b, s)
  if (isRider && !vehicles.length) vehicles = legacyToList(b.vehicle)
  const paymentProfile = b.payment ? validatePaymentProfile(b.payment) : {}
  const extra = {}
  for (const [k, v] of Object.entries(b)) if (!APPLY_KEYS.has(k)) extra[k] = v // typed answers sent at top level
  const details = { ...b.details, ...extra }
  if (JSON.stringify(details).length > 20_000) throw invalid('Details are too long', { details: 'Too large' })
  const phone = b.phone ? normalizePhone(b.phone) : req.user.phone
  if (!phone) throw invalid('Enter a valid phone number', { phone: 'Invalid phone' })
  let payout = b.payout || { method: 'mpesa', phone: req.user.phone, accountName: req.user.name }
  const pp = normalizePhone(payout.phone)
  if (!pp) throw invalid('Enter a valid M-Pesa payout number', { 'payout.phone': 'Invalid phone' })
  payout = { ...payout, phone: pp }
  const now = new Date().toISOString()
  const documents = { ...b.documents, files: b.docs.map((d) => ({ ...d, status: 'pending', uploadedAt: now })) }
  const vehicle = b.vehicle || {}
  const existing = await getMyProvider(req.user.id)
  if (existing && !['draft', 'rejected'].includes(existing.status)) throw conflict(existing.status === 'pending' ? 'Your application is already under review' : 'You already have a provider account')
  const slug = ['rider', 'mover'].includes(b.type) ? 'rider-agreement' : 'provider-agreement'
  const cols = [b.type, b.businessName, b.description || null, phone, b.whatsapp ? normalizePhone(b.whatsapp) : null, b.email || null, b.categories, b.areaId || null, b.address || null,
    b.landmark || null, b.lat ?? null, b.lng ?? null, b.serviceRadiusKm ?? 10, JSON.stringify(b.hours || {}), b.logoUrl || null, b.coverUrl || null, JSON.stringify(b.gallery),
    JSON.stringify(vehicle), JSON.stringify(documents), JSON.stringify(details), JSON.stringify(payout)]
  const prov = await tx(async (t) => {
    const sql = existing
      ? `update providers set type=$2, business_name=$3, description=$4, phone=$5, whatsapp=$6, email=$7, categories=$8, area_id=$9, address=$10, landmark=$11, lat=$12, lng=$13,
           service_radius_km=$14, hours=$15::jsonb, logo_url=$16, cover_url=$17, gallery=$18::jsonb, vehicle=$19::jsonb, documents=$20::jsonb, details=$21::jsonb, payout=$22::jsonb,
           status='pending', rejection_reason=null, submitted_at=now(), updated_at=now() where id=$1 returning *`
      : `insert into providers(user_id, type, business_name, description, phone, whatsapp, email, categories, area_id, address, landmark, lat, lng, service_radius_km, hours, logo_url,
           cover_url, gallery, vehicle, documents, details, payout, status, submitted_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,$17,$18::jsonb,$19::jsonb,$20::jsonb,$21::jsonb,$22::jsonb,'pending',now()) returning *`
    const p = await t.one(sql, [existing ? existing.id : req.user.id, ...cols])
    const page = await t.one('select version from pages where slug = $1', [slug])
    if (page) {
      const seen = await t.one('select 1 as x from consents where user_id = $1 and doc_slug = $2 and version = $3', [req.user.id, slug, page.version])
      if (!seen) await t.exec('insert into consents(user_id, doc_slug, version, ip) values ($1,$2,$3,$4)', [req.user.id, slug, page.version, req.ip || null])
    }
    await t.exec('update providers set vehicles = $2::jsonb, active_vehicle_id = $3, payment = $4::jsonb where id = $1', [p.id, JSON.stringify(vehicles), vehicles[0]?.id || null, JSON.stringify(paymentProfile)])
    return p
  })
  await audit(req, 'provider.apply', 'provider', prov.id, { type: b.type, agreement: slug })
  const admins = await q(`select id from users where 'admin' = any(roles) and status = 'active'`)
  for (const a of admins) await notify(a.id, { type: 'admin', title: `New ${b.type} application`, body: `${b.businessName} is waiting for review.`, data: { providerId: prov.id } })
  rt.admin('provider:applied', { id: prov.id, type: b.type, name: b.businessName })
  res.status(201).json(prov)
}))

// ---- everything below needs a provider account ----
const mine = wrap(async (req, _res, next) => {
  const p = await getMyProvider(req.user.id)
  if (!p) throw forbidden('Apply to become a provider first')
  req.provider = p
  next()
})
const approved = (req, _res, next) => (req.provider.status === 'approved' ? next() : next(forbidden('Your account is not approved yet')))
r.use(['/me', '/items', '/hours', '/status', '/earnings', '/payouts', '/orders'], mine)

r.get('/me', wrap(async (req, res) => {
  const p = req.provider
  const stats = await one(
    `select (select count(*)::int from orders where provider_id = $1 and provider_status = 'pending' and status = 'placed') as pending_orders,
            (select count(*)::int from provider_items where provider_id = $1) as items`, [p.id])
  res.json({ ...p, ...stats })
}))

const patchSchema = z.object(Object.fromEntries(Object.entries(profileFields).map(([k, v]) => [k, v.optional()]))).extend({ docs: z.array(docSchema).max(15).optional() })
r.patch('/me', wrap(async (req, res) => {
  const b = parse(patchSchema, req.body)
  if (b.phone) { b.phone = normalizePhone(b.phone); if (!b.phone) throw invalid('Enter a valid phone number', { phone: 'Invalid phone' }) }
  if (b.whatsapp) b.whatsapp = normalizePhone(b.whatsapp) || undefined
  if (b.payout) { const pp = normalizePhone(b.payout.phone); if (!pp) throw invalid('Enter a valid M-Pesa payout number', { 'payout.phone': 'Invalid phone' }); b.payout = { ...b.payout, phone: pp } }
  const p = req.provider
  if (b.documents || b.docs) {
    const files = [...(p.documents?.files || []), ...(b.docs || []).map((d) => ({ ...d, status: 'pending', uploadedAt: new Date().toISOString() }))]
    b.documents = { ...(p.documents || {}), ...(b.documents || {}), files }
  }
  if (b.payment) b.payment = validatePaymentProfile(b.payment)
  if (b.vehicles && ['rider', 'mover'].includes(p.type)) {
    b.vehicles = cleanVehicles(b.vehicles, p.type, await getSettings(), { requireLicence: false })
    if (!b.vehicles.length) throw invalid('Keep at least one vehicle', { vehicles: 'Required' })
    const act = b.vehicles.find((v) => v.id === p.activeVehicleId) || b.vehicles[0]
    b.activeVehicleId = act.id
    b.vehicle = { ...(p.vehicle || {}), ...activeFrom(act) }
  } else delete b.vehicles
  if (b.vehicle && !b.vehicles) b.vehicle = { ...(p.vehicle || {}), ...b.vehicle }
  if (b.details) b.details = { ...(p.details || {}), ...b.details }
  const row = await update('providers', 'id', p.id, b,
    ['businessName', 'description', 'phone', 'whatsapp', 'email', 'categories', 'areaId', 'address', 'landmark', 'lat', 'lng', 'serviceRadiusKm', 'hours', 'logoUrl', 'coverUrl', 'gallery', 'vehicle', 'documents', 'details', 'payout', 'payment', 'vehicles', 'activeVehicleId'],
    { json: ['hours', 'gallery', 'vehicle', 'documents', 'details', 'payout', 'payment', 'vehicles'] })
  await audit(req, 'provider.update', 'provider', p.id, { fields: Object.keys(b) })
  res.json(row)
}))

// ---- catalogue items ----
const itemSchema = z.object({
  categoryId: str(60).optional().nullable(), groupName: str(80).optional().nullable(), group: str(80).optional(), name: str(160).min(1), unit: str(40).optional().nullable(),
  price: z.coerce.number().int().min(0).max(5_000_000).nullable().optional(), description: str(600).optional().nullable(), imageUrl: str(500).optional().nullable(),
  available: z.boolean().optional(), featured: z.boolean().optional(), sort: z.coerce.number().int().min(0).max(10000).optional(),
})
const itemCols = ['categoryId', 'groupName', 'name', 'unit', 'price', 'description', 'imageUrl', 'available', 'featured', 'sort']
const noRider = (req, _res, next) => (['rider', 'mover'].includes(req.provider.type) ? next(forbidden('Riders do not have a catalogue')) : next())
const refreshFromPrice = (id) => one(`update providers set from_price = (select min(price) from provider_items where provider_id = $1 and available and price is not null) where id = $1 returning id`, [id])
async function checkCategory(id) { if (id && !(await one('select 1 as x from categories where id = $1', [id]))) throw invalid('Unknown category', { categoryId: 'Unknown category' }) }

r.get('/items', noRider, wrap(async (req, res) => {
  res.json(await q('select * from provider_items where provider_id = $1 order by sort, group_name nulls last, name', [req.provider.id]))
}))
r.post('/items', noRider, wrap(async (req, res) => {
  const b = parse(itemSchema, req.body)
  if (b.group && !b.groupName) b.groupName = b.group
  await checkCategory(b.categoryId)
  const n = (await one('select count(*)::int as n from provider_items where provider_id = $1', [req.provider.id])).n
  if (n >= 500) throw conflict('Item limit reached')
  const it = await one(
    `insert into provider_items(provider_id, category_id, group_name, name, unit, price, description, image_url, available, featured, sort)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning *`,
    [req.provider.id, b.categoryId || null, b.groupName || null, b.name, b.unit || null, b.price ?? null, b.description || null, b.imageUrl || null, b.available ?? true, b.featured ?? false, b.sort ?? 0])
  await refreshFromPrice(req.provider.id)
  res.status(201).json(it)
}))
r.patch('/items/:id', noRider, wrap(async (req, res) => {
  const b = parse(itemSchema.partial(), req.body)
  if (b.group && !b.groupName) b.groupName = b.group
  await checkCategory(b.categoryId)
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) throw notFound('Item not found')
  const it = await one('select id from provider_items where id = $1 and provider_id = $2', [req.params.id, req.provider.id])
  if (!it) throw notFound('Item not found')
  const row = await update('provider_items', 'id', it.id, b, itemCols)
  await refreshFromPrice(req.provider.id)
  res.json(row)
}))
r.delete('/items/:id', noRider, wrap(async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) throw notFound('Item not found')
  const it = await one('delete from provider_items where id = $1 and provider_id = $2 returning id', [req.params.id, req.provider.id])
  if (!it) throw notFound('Item not found')
  await refreshFromPrice(req.provider.id)
  res.json({ ok: true })
}))

// ---- hours / open-closed ----
r.put('/hours', wrap(async (req, res) => {
  const { hours } = parse(z.object({ hours: hoursSchema }), req.body)
  res.json((await update('providers', 'id', req.provider.id, { hours }, ['hours'], { json: ['hours'] })).hours)
}))
r.get('/hours', wrap(async (req, res) => res.json(req.provider.hours)))
r.post('/status', noRider, approved, wrap(async (req, res) => {
  const { open } = parse(z.object({ open: z.boolean() }), req.body)
  const p = await one('update providers set accepting_orders = $2, online = $2, updated_at = now() where id = $1 returning id, online, accepting_orders', [req.provider.id, open])
  res.json({ open: p.acceptingOrders, online: p.online })
}))

// ---- orders (provider side) ----
r.get('/orders', wrap(async (req, res) => {
  const f = parse(z.object({ status: z.enum(['new', 'active', 'done', 'all']).default('all'), limit: z.coerce.number().int().min(1).max(50).default(30), offset: z.coerce.number().int().min(0).default(0) }), req.query)
  const w = { new: `and o.status = 'placed' and o.provider_status = 'pending'`, active: `and o.status in ('accepted','ready','assigned','picked_up','on_the_way')`, done: `and o.status in ('delivered','cancelled')`, all: '' }[f.status]
  const rows = await listOrders(`o.provider_id = $1 and o.status <> 'pending_payment' ${w}`, [req.provider.id], f)
  const v = viewerOf(req.user)
  res.json(rows.map((o) => shapeOrder(o, v)))
}))
const act = (fn) => wrap(async (req, res) => {
  const { o } = await providerOrder(req)
  await fn(o, req)
  res.json(shapeOrder(await loadOrder(o.id), viewerOf(req.user), await orderEvents(o.id)))
})
r.post('/orders/:id/accept', act((o, req) => providerAccept(o, req.user)))
r.post('/orders/:id/reject', act((o, req) => providerReject(o, req.user, parse(z.object({ reason: str(200).optional() }), req.body).reason)))
r.post('/orders/:id/ready', act((o, req) => providerReady(o, req.user)))
r.post('/orders/:id/start', act((o, req) => providerStart(o, req.user)))
r.post('/orders/:id/confirm-payment', act((o, req) => confirmShopPayment(o, req.user, parse(z.object({ mpesaCode: str(12).optional() }), req.body))))
r.post('/orders/:id/complete', act((o, req) => serviceComplete(o, req.user, parse(z.object({ code: str(10).min(1), lat: num(-90, 90).optional(), lng: num(-180, 180).optional() }), req.body))))

// ---- earnings & payouts (works for every provider type incl. riders) ----
const heldSql = `coalesce((select sum(amount) from payouts where user_id = $1 and status in ('requested','approved')), 0)::int`
r.get('/earnings', wrap(async (req, res) => {
  const p = req.provider
  const u = await one('select wallet_balance from users where id = $1', [req.user.id])
  const sum = (since) => `coalesce(sum(case when provider_id = $1 then provider_earning else 0 end + case when rider_id = $1 then rider_earning else 0 end) filter (where delivered_at >= ${since}), 0)::int`
  const t = await one(
    `select ${sum(`date_trunc('day', now())`)} as today, ${sum(`now() - interval '7 days'`)} as week, ${sum(`date_trunc('month', now())`)} as month, ${sum(`'-infinity'::timestamptz`)} as total,
            count(*) filter (where status = 'delivered')::int as jobs,
            count(*) filter (where status in ('placed','accepted','ready','assigned','picked_up','on_the_way'))::int as in_progress
       from orders where provider_id = $1 or rider_id = $1`, [p.id])
  const held = (await one(`select ${heldSql} as h`, [req.user.id])).h
  const cash = await one(`select coalesce(sum(amount) filter (where status = 'owing'), 0)::int as owing from rider_cash where user_id = $1`, [req.user.id])
  const recent = await q(
    `select id, leg, category_id, status, delivered_at, case when provider_id = $1 then provider_earning else 0 end + case when rider_id = $1 then rider_earning else 0 end as earning
       from orders where (provider_id = $1 or rider_id = $1) and status = 'delivered' order by delivered_at desc limit 20`, [p.id])
  const ledger = await q('select id, kind, amount, balance_after, order_id, note, created_at from ledger where user_id = $1 order by id desc limit 30', [req.user.id])
  const s = await getSettings()
  res.json({ balance: u.walletBalance, held, available: Math.max(0, u.walletBalance - held), minPayout: s.payouts.minAmount, cashOwing: cash.owing, ...t, tier: p.tier, recent, ledger })
}))

r.get('/payouts', wrap(async (req, res) => {
  res.json(await q('select id, amount, method, status, requested_at, processed_at, mpesa_ref, note from payouts where user_id = $1 order by requested_at desc limit 50', [req.user.id]))
}))
r.post('/payouts', approved, wrap(async (req, res) => {
  const b = parse(z.object({ amount: z.coerce.number().int().min(1), method: z.object({ method: z.string().max(20).optional(), phone: str(20).optional(), accountName: str(100).optional() }).optional() }), req.body)
  const s = await getSettings()
  if (b.amount < s.payouts.minAmount) throw invalid(`Minimum payout is KES ${s.payouts.minAmount}`, { amount: `Min ${s.payouts.minAmount}` })
  let method = { ...(req.provider.payout || {}), ...(b.method || {}) }
  if (!method.phone) throw invalid('Add an M-Pesa payout number', { method: 'Required' })
  const ph = normalizePhone(method.phone)
  if (!ph) throw invalid('Enter a valid M-Pesa number', { method: 'Invalid phone' })
  method = { method: 'mpesa', ...method, phone: ph }
  const row = await tx(async (t) => {
    const u = await t.one('select wallet_balance from users where id = $1 for update', [req.user.id])
    const held = (await t.one(`select ${heldSql} as h`, [req.user.id])).h
    if (b.amount > u.walletBalance - held) throw conflict(`Only KES ${Math.max(0, u.walletBalance - held)} is available to withdraw`)
    return t.one('insert into payouts(user_id, provider_id, amount, method) values ($1,$2,$3,$4::jsonb) returning *', [req.user.id, req.provider.id, b.amount, JSON.stringify(method)])
  })
  await audit(req, 'payout.request', 'payout', row.id, { amount: b.amount })
  for (const a of await q(`select id from users where 'admin' = any(roles) and status = 'active'`)) await notify(a.id, { type: 'admin', title: 'Payout requested', body: `KES ${b.amount} from ${req.provider.businessName}`, data: { payoutId: row.id } })
  rt.admin('payout:requested', { id: row.id, amount: b.amount })
  res.status(201).json(row)
}))

export default r
