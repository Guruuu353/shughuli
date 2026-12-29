import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { q, one, exec, tx, update } from '../db.js'
import { wrap, parse, badRequest, notFound, invalid, conflict, AppError } from '../lib/errors.js'
import { hashPassword, verifyPassword } from '../lib/auth.js'
import { audit } from '../lib/audit.js'
import { requireAuth, publicUser } from '../middleware/auth.js'
import { setMarketingConsent, marketingSchema } from '../lib/consent.js'

export const mount = '/me'
const r = Router()
r.use(requireAuth)

const passwordSchema = z.string().min(8, 'At least 8 characters').max(72, 'At most 72 characters').refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), 'Include at least one letter and one number')

r.get('/', wrap(async (req, res) => res.json(publicUser(req.user))))

r.patch('/', wrap(async (req, res) => {
  const b = parse(z.object({
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().toLowerCase().email('Enter a valid email').max(120).nullable().or(z.literal('').transform(() => null)),
    avatarUrl: z.string().trim().url().max(500).nullable(),
    lang: z.enum(['en', 'sw']),
    areaId: z.string().max(60).nullable(),
    marketingOptIn: z.boolean(),
  }).partial(), req.body)
  if (b.email && b.email !== req.user.email && await one('select 1 as x from users where email = $1 and id <> $2', [b.email, req.user.id])) {
    throw conflict('That email is already registered', { email: 'Already registered' })
  }
  if (b.areaId && !(await one('select 1 as x from areas where id = $1', [b.areaId]))) throw invalid('Unknown area', { areaId: 'Unknown area' })
  const u = await update('users', 'id', req.user.id, b, ['name', 'email', 'avatarUrl', 'lang', 'areaId', 'marketingOptIn'])
  res.json(publicUser(u))
}))

r.post('/password', wrap(async (req, res) => {
  const b = parse(z.object({ current: z.string().min(1, 'Enter your current password').max(200), next: passwordSchema }), req.body)
  if (!(await verifyPassword(b.current, req.user.passwordHash))) throw invalid('Current password is wrong', { current: 'Wrong password' })
  await exec('update users set password_hash = $1, updated_at = now() where id = $2', [await hashPassword(b.next), req.user.id])
  await audit(req, 'me.password_change', 'user', req.user.id)
  res.json({ ok: true })
}))

// ---- location (consent-gated) ----
const locLimit = rateLimit({
  windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => req.user?.id || 'anon',
  handler: (_req, res) => res.status(429).json({ error: { code: 'rate_limited', message: 'Slow down' } }),
})
r.post('/location', locLimit, wrap(async (req, res) => {
  const b = parse(z.object({
    lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180),
    accuracy: z.coerce.number().min(0).optional().transform((a) => (a == null || !Number.isFinite(a) ? undefined : Math.min(a, 100000))),
  }), req.body)
  if (!req.user.locationConsent) return res.json({ ok: true, stored: false }) // nothing is kept without consent
  await tx(async ({ exec: e }) => {
    await e('update users set last_lat = $1, last_lng = $2, last_location_at = now() where id = $3', [b.lat, b.lng, req.user.id])
    await e('insert into location_logs(user_id, lat, lng, accuracy) values ($1,$2,$3,$4)', [req.user.id, b.lat, b.lng, b.accuracy ?? null])
  })
  res.json({ ok: true, stored: true })
}))

// PATCH /me/consent {location?: bool, marketing?: {optIn, channels?: {push,sms,whatsapp,email}}}; at least one key.
r.patch('/consent', wrap(async (req, res) => {
  const b = parse(z.object({ location: z.boolean().optional(), marketing: marketingSchema.optional() })
    .refine((x) => x.location !== undefined || x.marketing, { message: 'Nothing to change' }), req.body)
  let u = req.user
  if (b.location !== undefined) u = await tx(async ({ one: o, exec: e }) => {
    // withdrawing consent also erases the last known position (logs follow the 90-day retention job)
    const row = b.location
      ? await o('update users set location_consent = true, updated_at = now() where id = $1 returning *', [req.user.id])
      : await o('update users set location_consent = false, last_lat = null, last_lng = null, last_location_at = null, updated_at = now() where id = $1 returning *', [req.user.id])
    await e('insert into consents(user_id, doc_slug, version) values ($1,$2,$3)', [req.user.id, b.location ? 'location-granted' : 'location-withdrawn', 1])
    return row
  })
  if (b.location !== undefined) await audit(req, b.location ? 'me.location_consent_on' : 'me.location_consent_off', 'user', req.user.id)
  if (b.marketing) {
    u = await setMarketingConsent(req, req.user.id, b.marketing, 'settings')
    await audit(req, b.marketing.optIn ? 'me.marketing_opt_in' : 'me.marketing_opt_out', 'user', req.user.id, { channels: u.marketingChannels })
  }
  res.json(publicUser(u))
}))

// default proximity alert for all orders (0 = off)
r.patch('/alerts', wrap(async (req, res) => {
  const b = parse(z.object({ radiusM: z.coerce.number().int().min(0).max(10000) }), req.body)
  await exec('update users set alert_radius_m = $2 where id = $1', [req.user.id, b.radiusM])
  res.json({ ok: true, radiusM: b.radiusM })
}))

// ---- addresses ----
const addrFields = {
  label: z.string().trim().min(1, 'Give it a name, e.g. Home').max(40),
  areaId: z.string().max(60).nullable().optional(),
  lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180),
  landmark: z.string().trim().max(200).nullable().optional(),
  building: z.string().trim().max(120).nullable().optional(), unit: z.string().trim().max(40).nullable().optional(), floor: z.string().trim().max(20).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(), kind: z.enum(['home', 'work', 'other']).optional(),
  contactPhone: z.string().trim().max(20).nullable().optional(), placeId: z.string().max(80).nullable().optional(),
  isDefault: z.boolean().optional(),
}
const EXTRA = ['building', 'unit', 'floor', 'notes', 'contactPhone', 'placeId']
const snake = (k) => k.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase())
const checkArea = async (areaId) => {
  if (areaId && !(await one('select 1 as x from areas where id = $1', [areaId]))) throw invalid('Unknown area', { areaId: 'Unknown area' })
}

r.get('/addresses', wrap(async (req, res) => {
  res.json(await q('select * from addresses where user_id = $1 order by is_default desc, created_at desc', [req.user.id]))
}))

r.post('/addresses', wrap(async (req, res) => {
  const b = parse(z.object(addrFields), req.body)
  await checkArea(b.areaId)
  const row = await tx(async ({ one: o, exec: e }) => {
    await e('select pg_advisory_xact_lock(hashtext($1))', ['addr:' + req.user.id])
    const n = (await o('select count(*)::int as n from addresses where user_id = $1', [req.user.id])).n
    if (n >= 20) throw badRequest('You can save up to 20 addresses')
    const def = b.isDefault || n === 0
    if (def) await e('update addresses set is_default = false where user_id = $1', [req.user.id])
    if (b.placeId && !(await o('select 1 as x from places where id = $1', [b.placeId]))) b.placeId = null
    return o('insert into addresses(user_id, label, area_id, lat, lng, landmark, is_default, building, unit, floor, notes, kind, contact_phone, place_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning *',
      [req.user.id, b.label, b.areaId || null, b.lat, b.lng, b.landmark || null, def, b.building || null, b.unit || null, b.floor || null, b.notes || null, b.kind || 'home', b.contactPhone || null, b.placeId || null])
  })
  res.status(201).json(row)
}))

r.patch('/addresses/:id', wrap(async (req, res) => {
  const b = parse(z.object(addrFields).partial(), req.body)
  await checkArea(b.areaId)
  const row = await tx(async ({ one: o, exec: e }) => {
    const cur = await o('select * from addresses where id = $1 and user_id = $2 for update', [req.params.id, req.user.id])
    if (!cur) throw notFound('Address not found')
    if (b.isDefault) await e('update addresses set is_default = false where user_id = $1', [req.user.id])
    const next = { ...b }
    if (b.isDefault === false && cur.isDefault) delete next.isDefault // there must always be one default; set another as default instead
    const has = (k) => next[k] !== undefined
    for (const k of EXTRA) if (has(k)) await e(`update addresses set ${snake(k)} = $1 where id = $2`, [k === 'placeId' && next[k] && !(await o('select 1 as x from places where id = $1', [next[k]])) ? null : next[k] || null, cur.id])
    if (has('kind') && next.kind) await e('update addresses set kind = $1 where id = $2', [next.kind, cur.id])
    return o(
      `update addresses set label = case when $1 then $2 else label end, area_id = case when $3 then $4 else area_id end,
         lat = case when $5 then $6 else lat end, lng = case when $7 then $8 else lng end,
         landmark = case when $9 then $10 else landmark end, is_default = case when $11 then $12 else is_default end
       where id = $13 returning *`,
      [has('label'), next.label ?? null, has('areaId'), next.areaId ?? null, has('lat'), next.lat ?? null, has('lng'), next.lng ?? null,
        has('landmark'), next.landmark ?? null, has('isDefault'), next.isDefault ?? null, cur.id])
  })
  res.json(row)
}))

r.delete('/addresses/:id', wrap(async (req, res) => {
  await tx(async ({ one: o, exec: e }) => {
    const cur = await o('delete from addresses where id = $1 and user_id = $2 returning *', [req.params.id, req.user.id])
    if (!cur) throw notFound('Address not found')
    if (cur.isDefault) await e('update addresses set is_default = true where id = (select id from addresses where user_id = $1 order by created_at desc limit 1)', [req.user.id])
  })
  res.json({ ok: true })
}))

// ---- notifications ----
r.get('/notifications', wrap(async (req, res) => {
  const f = parse(z.object({
    limit: z.coerce.number().int().min(1).max(100).default(30), before: z.string().datetime().optional(),
    unread: z.enum(['1', 'true']).optional(),
  }), req.query)
  const items = await q(
    `select * from notifications where user_id = $1 and ($2::timestamptz is null or created_at < $2)
       and ($3::boolean is not true or read = false) order by created_at desc limit $4`,
    [req.user.id, f.before || null, f.unread ? true : null, f.limit])
  const { n } = await one('select count(*)::int as n from notifications where user_id = $1 and read = false', [req.user.id])
  res.json({ items, unread: n })
}))

r.post('/notifications/read', wrap(async (req, res) => {
  const b = parse(z.object({ ids: z.array(z.string().uuid()).max(200).optional() }), req.body)
  if (b.ids?.length) await exec('update notifications set read = true where user_id = $1 and id = any($2::uuid[])', [req.user.id, b.ids])
  else await exec('update notifications set read = true where user_id = $1 and read = false', [req.user.id])
  const { n } = await one('select count(*)::int as n from notifications where user_id = $1 and read = false', [req.user.id])
  res.json({ ok: true, unread: n })
}))

// ---- web push ----
r.post('/push', wrap(async (req, res) => {
  const b = parse(z.object({ subscription: z.object({
    endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().min(1).max(300), auth: z.string().min(1).max(100) }),
  }) }), req.body)
  const s = b.subscription
  await exec(
    `insert into push_subscriptions(user_id, endpoint, p256dh, auth) values ($1,$2,$3,$4)
     on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
    [req.user.id, s.endpoint, s.keys.p256dh, s.keys.auth])
  res.status(201).json({ ok: true })
}))
r.delete('/push', wrap(async (req, res) => {
  const b = parse(z.object({ endpoint: z.string().url() }), req.body)
  await exec('delete from push_subscriptions where user_id = $1 and endpoint = $2', [req.user.id, b.endpoint])
  res.json({ ok: true })
}))

export default r
