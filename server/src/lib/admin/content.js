import { Router } from 'express'
import { z } from 'zod'
import { q, one, exec, tx } from '../../db.js'
import { wrap, parse, notFound, badRequest, conflict } from '../errors.js'
import { audit } from '../audit.js'
import { notify } from '../notify.js'
import { rt } from '../realtime.js'
import { getSettings, setSetting, DEFAULT_SETTINGS } from '../../settings.js'
import { PAY_SCHEMAS } from './payments.js'
import { mask } from '../secrets.js'
import { page, idParam, like, range, sendRows } from './util.js'

const r = Router()

// ---------------- banners ----------------
const PLACEMENTS = ['home_hero', 'home_mid', 'explore', 'feed', 'checkout']
const bannerBase = z.object({
  title: z.string().trim().min(1).max(120), subtitle: z.string().max(200).nullable(), imageUrl: z.string().max(500).nullable(), bg: z.string().max(200).nullable(),
  ctaLabel: z.string().max(40).nullable(), linkUrl: z.string().max(500).nullable(), placement: z.enum(PLACEMENTS),
  areaIds: z.array(z.string().max(40)).max(50), categoryIds: z.array(z.string().max(40)).max(50),
  startsAt: z.string().datetime({ offset: true }).nullable(), endsAt: z.string().datetime({ offset: true }).nullable(),
  sort: z.number().int().min(-1000).max(1000), status: z.enum(['draft', 'pending', 'active', 'paused', 'ended', 'rejected']),
  providerId: z.string().uuid().nullable(), pricePaid: z.number().int().min(0),
})
const bannerCreate = bannerBase.partial().required({ title: true, placement: true })
const bannerPatch = bannerBase.partial().strict()
const BCOLS = { title: 'title', subtitle: 'subtitle', imageUrl: 'image_url', bg: 'bg', ctaLabel: 'cta_label', linkUrl: 'link_url', placement: 'placement', areaIds: 'area_ids', categoryIds: 'category_ids', startsAt: 'starts_at', endsAt: 'ends_at', sort: 'sort', status: 'status', providerId: 'provider_id', pricePaid: 'price_paid' }

r.get('/banners', wrap(async (req, res) => {
  const f = parse(z.object({ placement: z.enum(PLACEMENTS).optional(), status: bannerBase.shape.status.optional() }), req.query)
  const p = [f.placement ?? null, f.status ?? null]
  res.json({ items: await q(
    `select b.*, coalesce(s.impressions,0) as impressions, coalesce(s.clicks,0) as clicks from banners b
       left join (select banner_id, sum(impressions) as impressions, sum(clicks) as clicks from banner_stats group by 1) s on s.banner_id = b.id
      where ($1::text is null or b.placement = $1) and ($2::text is null or b.status = $2) order by b.placement, b.sort, b.created_at desc`, p) })
}))
r.get('/banners/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id)
  const b = await one('select * from banners where id = $1', [id])
  if (!b) throw notFound('Banner not found')
  res.json({ ...b, daily: await q('select day, impressions, clicks from banner_stats where banner_id = $1 order by day desc limit 60', [id]) })
}))
r.post('/banners', wrap(async (req, res) => {
  const b = parse(bannerCreate, req.body)
  const keys = Object.keys(b)
  const row = await one(`insert into banners(${keys.map((k) => BCOLS[k]).join(',')}, created_by) values (${keys.map((_, i) => '$' + (i + 1)).join(',')}, $${keys.length + 1}) returning *`,
    [...keys.map((k) => b[k]), req.user.id])
  await audit(req, 'banner.create', 'banner', row.id, { title: row.title, placement: row.placement })
  res.status(201).json(row)
}))
r.patch('/banners/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id)
  const b = parse(bannerPatch, req.body)
  const keys = Object.keys(b)
  if (!keys.length) throw badRequest('Nothing to change')
  const row = await one(`update banners set ${keys.map((k, i) => `${BCOLS[k]} = $${i + 1}`).join(', ')} where id = $${keys.length + 1} returning *`, [...keys.map((k) => b[k]), id])
  if (!row) throw notFound('Banner not found')
  await audit(req, 'banner.update', 'banner', id, { fields: keys })
  res.json(row)
}))
r.delete('/banners/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id)
  const row = await one('delete from banners where id = $1 returning id, title', [id])
  if (!row) throw notFound('Banner not found')
  await audit(req, 'banner.delete', 'banner', id, { title: row.title })
  res.json({ ok: true })
}))

// ---------------- posts moderation ----------------
r.get('/posts', wrap(async (req, res) => {
  const { limit, offset } = page(req.query)
  const f = parse(z.object({ status: z.enum(['active', 'hidden', 'removed']).optional(), type: z.enum(['video', 'offer', 'tip', 'update', 'live']).optional(), providerId: z.string().uuid().optional(), q: z.string().max(80).optional() }), req.query)
  const p = [f.status ?? null, f.type ?? null, f.providerId ?? null, f.q ? like(f.q) : null]
  const w = `where ($1::text is null or po.status = $1) and ($2::text is null or po.type = $2) and ($3::uuid is null or po.provider_id = $3) and ($4::text is null or po.text ilike $4)`
  const total = (await one(`select count(*) as n from posts po ${w}`, p)).n
  const items = await q(
    `select po.*, pr.business_name, (select count(*) from post_reports x where x.post_id = po.id and x.status = 'open') as open_reports
       from posts po join providers pr on pr.id = po.provider_id ${w} order by po.created_at desc limit ${limit} offset ${offset}`, p)
  res.json({ items, total, limit, offset })
}))
r.patch('/posts/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id)
  const b = parse(z.object({ status: z.enum(['active', 'hidden', 'removed']).optional(), pinned: z.boolean().optional(), reason: z.string().max(300).optional() }).strict(), req.body)
  if (b.status === undefined && b.pinned === undefined) throw badRequest('Nothing to change')
  const row = await one('update posts set status = coalesce($2, status), pinned = coalesce($3, pinned) where id = $1 returning *', [id, b.status ?? null, b.pinned ?? null])
  if (!row) throw notFound('Post not found')
  await audit(req, 'post.' + (b.status ? b.status === 'active' ? 'restore' : b.status : 'pin'), 'post', id, { reason: b.reason || null, pinned: b.pinned })
  if (b.status && b.status !== 'active') {
    const pr = await one('select user_id from providers where id = $1', [row.providerId])
    if (pr) await notify(pr.userId, { type: 'moderation', title: 'Post ' + b.status, body: b.reason || 'Your post was reviewed by our team.', data: { postId: id } })
  }
  res.json(row)
}))
r.delete('/post-comments/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id)
  const row = await one(`update post_comments set status = 'hidden' where id = $1 returning id, post_id`, [id])
  if (!row) throw notFound('Comment not found')
  await audit(req, 'comment.hide', 'comment', id, { postId: row.postId })
  res.json({ ok: true })
}))

r.get('/post-reports', wrap(async (req, res) => {
  const { limit, offset } = page(req.query)
  const f = parse(z.object({ status: z.enum(['open', 'actioned', 'dismissed']).default('open') }), req.query)
  const total = (await one('select count(*) as n from post_reports where status = $1', [f.status])).n
  const items = await q(
    `select x.id, x.status, x.reason, x.created_at, x.resolution, x.resolved_at, x.post_id, x.comment_id, x.reporter_id, ru.name as reporter_name,
            po.text as post_text, po.type as post_type, po.status as post_status, po.media_url, pr.business_name,
            c.text as comment_text, c.status as comment_status
       from post_reports x join users ru on ru.id = x.reporter_id
       left join posts po on po.id = coalesce(x.post_id, (select post_id from post_comments where id = x.comment_id))
       left join providers pr on pr.id = po.provider_id left join post_comments c on c.id = x.comment_id
      where x.status = $1 order by x.created_at ${f.status === 'open' ? 'asc' : 'desc'} limit ${limit} offset ${offset}`, [f.status])
  res.json({ items, total, limit, offset })
}))
// action: dismiss | hide (hide the post or comment) | remove (remove post; hide comment)
r.post('/post-reports/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id)
  const b = parse(z.object({ action: z.enum(['dismiss', 'hide', 'remove']), note: z.string().max(300).optional() }), req.body)
  const out = await tx(async (t) => {
    const rep = await t.one('select * from post_reports where id = $1 for update', [id])
    if (!rep) throw notFound('Report not found')
    if (rep.status !== 'open') throw conflict('Report already resolved')
    if (b.action !== 'dismiss') {
      if (rep.commentId) await t.exec(`update post_comments set status = 'hidden' where id = $1`, [rep.commentId])
      else if (rep.postId) await t.exec('update posts set status = $2 where id = $1', [rep.postId, b.action === 'hide' ? 'hidden' : 'removed'])
    }
    // resolve every open report on the same target
    const upd = await t.q(
      `update post_reports set status = $1, resolved_by = $2, resolved_at = now(), resolution = $3
        where status = 'open' and (($4::uuid is not null and comment_id = $4) or ($4::uuid is null and post_id = $5)) returning id`,
      [b.action === 'dismiss' ? 'dismissed' : 'actioned', req.user.id, b.note || b.action, rep.commentId, rep.postId])
    return { rep, resolved: upd.length }
  })
  await audit(req, 'report.' + b.action, out.rep.commentId ? 'comment' : 'post', out.rep.commentId || out.rep.postId, { reportId: id, resolved: out.resolved, note: b.note || null })
  if (b.action !== 'dismiss' && out.rep.postId) {
    const o = await one('select pr.user_id from posts po join providers pr on pr.id = po.provider_id where po.id = $1', [out.rep.postId])
    if (o) await notify(o.userId, { type: 'moderation', title: 'Post ' + (b.action === 'hide' ? 'hidden' : 'removed'), body: 'A report on your post was reviewed.', data: { postId: out.rep.postId } })
  }
  res.json({ ok: true, resolved: out.resolved })
}))

// ---------------- tickets ----------------
r.get('/tickets', wrap(async (req, res) => {
  const { limit, offset } = page(req.query)
  const f = parse(z.object({ status: z.enum(['open', 'pending', 'resolved', 'closed']).optional(), priority: z.enum(['low', 'normal', 'high']).optional(), q: z.string().max(80).optional() }), req.query)
  const p = [f.status ?? null, f.priority ?? null, f.q ? like(f.q) : null]
  const w = `where ($1::text is null or t.status = $1) and ($2::text is null or t.priority = $2) and ($3::text is null or t.subject ilike $3 or u.name ilike $3 or u.phone like $3)`
  const total = (await one(`select count(*) as n from tickets t join users u on u.id = t.user_id ${w}`, p)).n
  const items = await q(`select t.*, u.name as user_name, u.phone as user_phone,
      (select count(*) from ticket_messages m where m.ticket_id = t.id) as messages
      from tickets t join users u on u.id = t.user_id ${w}
      order by (t.status in ('open','pending')) desc, t.priority = 'high' desc, t.updated_at desc limit ${limit} offset ${offset}`, p)
  res.json({ items, total, limit, offset })
}))
r.get('/tickets/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id)
  const t = await one('select t.*, u.name as user_name, u.phone as user_phone from tickets t join users u on u.id = t.user_id where t.id = $1', [id])
  if (!t) throw notFound('Ticket not found')
  const messages = await q('select m.*, u.name as author_name from ticket_messages m join users u on u.id = m.author_id where m.ticket_id = $1 order by m.created_at', [id])
  res.json({ ...t, messages })
}))
r.post('/tickets/:id/reply', wrap(async (req, res) => {
  const id = idParam(req.params.id)
  const b = parse(z.object({ body: z.string().trim().min(1).max(4000), attachmentUrl: z.string().max(500).optional(), status: z.enum(['pending', 'resolved', 'closed']).default('pending') }), req.body)
  const t = await one('select * from tickets where id = $1', [id])
  if (!t) throw notFound('Ticket not found')
  if (t.status === 'closed') throw conflict('Ticket is closed')
  const msg = await one('insert into ticket_messages(ticket_id, author_id, is_staff, body, attachment_url) values ($1,$2,true,$3,$4) returning *', [id, req.user.id, b.body, b.attachmentUrl ?? null])
  await exec('update tickets set status = $2, assigned_to = coalesce(assigned_to, $3), updated_at = now() where id = $1', [id, b.status, req.user.id])
  await audit(req, 'ticket.reply', 'ticket', id, { status: b.status })
  await notify(t.userId, { type: 'ticket', title: 'Support replied', body: b.body.slice(0, 140), data: { ticketId: id } })
  rt.user(t.userId, 'ticket:message', { ticketId: id, message: msg })
  res.status(201).json(msg)
}))
r.patch('/tickets/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id)
  const b = parse(z.object({ status: z.enum(['open', 'pending', 'resolved', 'closed']).optional(), priority: z.enum(['low', 'normal', 'high']).optional(), assignedTo: z.string().uuid().nullable().optional() }).strict(), req.body)
  const row = await one(`update tickets set status = coalesce($2, status), priority = coalesce($3, priority), assigned_to = case when $4::boolean then $5 else assigned_to end, updated_at = now() where id = $1 returning *`,
    [id, b.status ?? null, b.priority ?? null, b.assignedTo !== undefined, b.assignedTo ?? null])
  if (!row) throw notFound('Ticket not found')
  await audit(req, 'ticket.update', 'ticket', id, b)
  res.json(row)
}))
r.post('/tickets/:id/close', wrap(async (req, res) => {
  const id = idParam(req.params.id)
  const row = await one(`update tickets set status = 'closed', updated_at = now() where id = $1 returning *`, [id])
  if (!row) throw notFound('Ticket not found')
  await audit(req, 'ticket.close', 'ticket', id)
  await notify(row.userId, { type: 'ticket', title: 'Ticket closed', body: row.subject, data: { ticketId: id } })
  res.json(row)
}))

// ---------------- settings ----------------
const PHONE = z.string().regex(/^(\+?\d{9,15})?$/, 'Digits only (optional leading +), e.g. 0712345678 or +254712345678')
const URL = z.string().max(200).regex(/^$|^https?:\/\/[^\s.]+\.[^\s]+$/, 'Enter a full link starting with https://')
const pct = z.number().min(0).max(100), money = z.number().min(0).max(10_000_000), str = z.string().max(300)
const SCHEMAS = {
  app: z.object({ name: z.string().min(1).max(60), tagline: str, city: str, supportPhone: PHONE, whatsapp: PHONE, email: z.string().max(120).regex(/^$|^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, 'Enter a valid email address'),
    company: z.object({ name: str, legalName: str, address: str, kraPin: z.string().regex(/^$|^[A-Z]\d{9}[A-Z]$/, 'KRA PIN looks like A000000000A (letter, 9 digits, letter)'), dataProtectionRegNo: str }).strict(),
    supportHours: str, smsSenderId: z.string().regex(/^[A-Za-z0-9]{0,11}$/, 'Up to 11 letters or digits, no spaces'),
    defaultLanguage: z.enum(['en', 'sw']), currency: z.string().regex(/^[A-Z]{3}$/, 'Three capital letters, e.g. KES'),
    termsVersion: z.string().regex(/^[0-9][0-9.]{0,9}$/, 'Digits and dots only, e.g. 2.1'), privacyVersion: z.string().regex(/^[0-9][0-9.]{0,9}$/, 'Digits and dots only, e.g. 2.1'),
    social: z.object({ website: URL, facebook: URL, instagram: URL, tiktok: URL, x: URL, youtube: URL }).strict(),
    maintenance: z.object({ enabled: z.boolean(), message: z.string().max(300) }).strict(),
    referralReward: z.number().min(0).max(100000) }).strict(),
  live: z.object({ stunUrls: z.array(z.string().regex(/^stuns?:[^\s]+$/, 'Must start with stun: or stuns:')).max(5), turnUrls: z.array(z.string().regex(/^turns?:[^\s]+$/, 'Must start with turn: or turns:')).max(5), turnUsername: z.string().max(200), turnCredential: z.string().max(200) }).strict(),
  marketing: z.object({ adPrices: z.object({ home_hero: money, home_mid: money, explore: money, feed: money, featured: money }).strict(), minDays: z.number().int().min(1).max(90), maxDays: z.number().int().min(1).max(90) }).strict()
    .refine((m) => m.maxDays >= m.minDays, { message: 'Max days must be at least min days', path: ['maxDays'] }),
  modes: z.record(z.string().regex(/^[a-z_]{2,20}$/), z.object({ label: str, emoji: z.string().max(8), base: money, perKm: money, freeKm: z.number().min(0).max(100), maxKm: z.number().min(0).max(1000), speed: z.number().min(1).max(200), note: str }).strict()),
  pricing: z.object({ serviceFeePct: pct, roadFactor: z.number().min(1).max(3), roundTo: z.number().min(1).max(1000), rushMultiplier: z.number().min(1).max(5), nightSurcharge: money, nightStartHour: z.number().int().min(0).max(23), nightEndHour: z.number().int().min(0).max(23), perItemAfter: z.number().min(0).max(100), perItem: money, maxHandling: money, heavyHandling: money, heavyCategories: z.array(z.string().max(40)).max(40), veryHeavyCategories: z.array(z.string().max(40)).max(40),
    modeMaxClass: z.record(z.string().max(20), z.enum(['light', 'medium', 'heavy'])),
    weightClassFee: z.object({ light: money, medium: money, heavy: money }).strict(), mediumItems: z.number().min(1).max(1000), heavyItems: z.number().min(1).max(1000),
    rushHourSurcharge: money, rushHours: z.array(z.tuple([z.number().min(0).max(24), z.number().min(0).max(24)])).max(6), shortTripKm: z.number().min(0).max(50), nearbyKm: z.number().min(0).max(10), nearbyDiscountPct: pct, stopFee: money }).strict(),
  routing: z.object({ enabled: z.boolean(), baseUrl: z.string().url().max(200), timeoutMs: z.number().min(500).max(20000), cacheMinutes: z.number().min(0).max(1440), profiles: z.record(z.string().max(20), z.string().max(40)) }).strict(),
  speeds: z.object({ kmh: z.record(z.string().max(20), z.number().min(1).max(200)), dwellShopMin: z.number().min(0).max(120), dispatchMin: z.number().min(0).max(120), dwellHandoverMin: z.number().min(0).max(60) }).strict(),
  geocoding: z.object({ enabled: z.boolean(), baseUrl: z.string().url().max(200), userAgent: z.string().max(200), viewbox: z.string().max(80), cacheMinutes: z.number().min(0).max(100000) }).strict(),
  commission: z.object({ starter: pct, pro: pct, business: pct }).strict(),
  tiers: z.object({ pro: z.object({ minJobs: z.number().int().min(0), minRating: z.number().min(0).max(5) }).strict(), business: z.object({ minJobs: z.number().int().min(0), minRating: z.number().min(0).max(5) }).strict() }).strict(),
  payouts: z.object({ minAmount: money }).strict(),
  orders: z.object({ cancelWindowMinutes: z.number().min(0).max(1440), dispatchRadiusKm: z.number().min(0.2).max(200), dispatchExpandAfterMin: z.number().min(0).max(240), dispatchExpandKm: z.number().min(0.2).max(200), nearbyViewKm: z.number().min(0.5).max(200), serviceStart: z.string().regex(/^\d\d:\d\d$/, 'HH:MM'), serviceEnd: z.string().regex(/^\d\d:\d\d$/, 'HH:MM'), minWindowMinutes: z.number().min(15).max(600), minLeadMinutes: z.number().min(0).max(1440), maxDaysAhead: z.number().int().min(0).max(90), dispatchLeadMinutes: z.number().min(0).max(1440), maxCashOrder: money, riderCashLimit: money, laundryPrepHours: z.object({ standard: z.number().min(1).max(500), express: z.number().min(1).max(500) }).strict(), expressMultiplier: z.number().min(1).max(5), maxBudgetOverrunPct: pct }).strict(),
  flags: z.object({ liveEnabled: z.boolean(), adsEnabled: z.boolean(), cashOnDelivery: z.boolean(), walletEnabled: z.boolean(), registrationOpen: z.boolean() }).strict(),
}
Object.assign(SCHEMAS, PAY_SCHEMAS)
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v)
const merge = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = isObj(v) && isObj(o[k]) ? merge(o[k], v) : v; return o }

// secrets never leave the server: the mpesa group is masked (edit it via /admin/payments/mpesa-settings)
const masked = (s) => { const m = structuredClone(s); const x = m.mpesa || {}; for (const k of ['consumerKey', 'consumerSecret', 'passkey']) x[k] = mask(x[k]); x.callbackSecret = x.callbackSecret ? '••••' : ''; if (x.b2c) x.b2c.securityCredential = mask(x.b2c.securityCredential); return m }
r.get('/settings', wrap(async (_req, res) => res.json(masked(await getSettings(true)))))
// PUT /admin/settings {group: partialValue, ...} -- each group is deep-merged into the current value, then validated in full.
async function saveGroups(req, res, patch) {
  const groups = Object.keys(patch)
  if (!groups.length) throw badRequest('Nothing to change')
  if (groups.includes('mpesa')) throw badRequest('M-Pesa credentials are edited at /admin/payments/mpesa-settings', { mpesa: 'Use the Payments tab' })
  const unknown = groups.filter((g) => !(g in DEFAULT_SETTINGS))
  if (unknown.length) throw badRequest('Unknown setting group: ' + unknown.join(', '), Object.fromEntries(unknown.map((g) => [g, 'Unknown group'])))
  const cur = await getSettings(true)
  const next = {}, fields = {}
  for (const g of groups) {
    if (!isObj(patch[g])) { fields[g] = 'Must be an object'; continue }
    const base = g === 'modes' ? { ...cur.modes } : cur[g]
    const merged = merge(base, patch[g])
    if (g === 'modes') for (const [k, v] of Object.entries(patch.modes)) if (v === null) delete merged[k]
    const res2 = SCHEMAS[g].safeParse(merged)
    if (!res2.success) for (const i of res2.error.issues) fields[g + '.' + i.path.join('.')] = i.message
    else next[g] = res2.data
  }
  if (Object.keys(fields).length) throw parse(z.never(), 0) || badRequest('Invalid settings', fields)
  for (const g of groups) await setSetting(g, next[g], req.user.id)
  await audit(req, 'settings.update', 'settings', groups.join(','), { groups, before: Object.fromEntries(groups.map((g) => [g, cur[g]])), after: next })
  res.json(masked(await getSettings(true)))
}
r.put('/settings', wrap((req, res) => saveGroups(req, res, req.body || {})))
r.put('/settings/:group', wrap((req, res) => saveGroups(req, res, { [req.params.group]: req.body || {} })))

// ---------------- pages (versioned) ----------------
const SLUG = z.string().regex(/^[a-z0-9][a-z0-9-]{0,60}$/, 'Lowercase letters, numbers and dashes')
const pageBody = z.object({ title: z.string().trim().min(1).max(160), bodyMd: z.string().min(1).max(200_000), kind: z.enum(['legal', 'help', 'info']), requiresConsent: z.boolean(), published: z.boolean() })
const snapshot = (t, pg, userId) => t.exec('insert into page_versions(slug, version, title, body_md, kind, created_by) values ($1,$2,$3,$4,$5,$6) on conflict do nothing', [pg.slug, pg.version, pg.title, pg.bodyMd, pg.kind, userId])

r.get('/pages', wrap(async (_req, res) => res.json({ items: await q('select slug, title, kind, version, requires_consent, published, updated_at from pages order by kind, slug') })))
r.get('/pages/:slug', wrap(async (req, res) => {
  const pg = await one('select * from pages where slug = $1', [req.params.slug])
  if (!pg) throw notFound('Page not found')
  res.json({ ...pg, versions: await q('select version, title, created_at, created_by from page_versions where slug = $1 order by version desc', [pg.slug]) })
}))
r.get('/pages/:slug/versions/:v', wrap(async (req, res) => {
  const v = await one('select * from page_versions where slug = $1 and version = $2', [req.params.slug, Number(req.params.v) || 0])
  if (!v) throw notFound('Version not found')
  res.json(v)
}))
r.post('/pages', wrap(async (req, res) => {
  const b = parse(pageBody.partial().required({ title: true, bodyMd: true }).extend({ slug: SLUG }), req.body)
  const pg = await tx(async (t) => {
    if (await t.one('select 1 as x from pages where slug = $1', [b.slug])) throw conflict('A page with that slug exists')
    const row = await t.one('insert into pages(slug, title, body_md, kind, requires_consent, published, updated_by) values ($1,$2,$3,$4,$5,$6,$7) returning *',
      [b.slug, b.title, b.bodyMd, b.kind ?? 'info', b.requiresConsent ?? false, b.published ?? true, req.user.id])
    await snapshot(t, row, req.user.id)
    return row
  })
  await audit(req, 'page.create', 'page', pg.slug, { title: pg.title })
  res.status(201).json(pg)
}))
async function savePage(req, res) {
  const b = parse(pageBody.partial().strict(), req.body)
  const pg = await tx(async (t) => {
    const cur = await t.one('select * from pages where slug = $1 for update', [req.params.slug])
    if (!cur) throw notFound('Page not found')
    await snapshot(t, cur, cur.updatedBy)
    const contentChanged = (b.title !== undefined && b.title !== cur.title) || (b.bodyMd !== undefined && b.bodyMd !== cur.bodyMd)
    const version = contentChanged ? cur.version + 1 : cur.version
    const row = await t.one(`update pages set title=$2, body_md=$3, kind=$4, requires_consent=$5, published=$6, version=$7, updated_at=now(), updated_by=$8 where slug=$1 returning *`,
      [cur.slug, b.title ?? cur.title, b.bodyMd ?? cur.bodyMd, b.kind ?? cur.kind, b.requiresConsent ?? cur.requiresConsent, b.published ?? cur.published, version, req.user.id])
    if (contentChanged) await snapshot(t, row, req.user.id)
    return row
  })
  await audit(req, 'page.update', 'page', pg.slug, { version: pg.version, fields: Object.keys(b) })
  res.json(pg)
}
r.put('/pages/:slug', wrap(savePage))
r.patch('/pages/:slug', wrap(savePage))
r.post('/pages/:slug/restore', wrap(async (req, res) => {
  const b = parse(z.object({ version: z.number().int().min(1) }), req.body)
  const pg = await tx(async (t) => {
    const cur = await t.one('select * from pages where slug = $1 for update', [req.params.slug])
    if (!cur) throw notFound('Page not found')
    await snapshot(t, cur, cur.updatedBy)
    const old = await t.one('select * from page_versions where slug = $1 and version = $2', [cur.slug, b.version])
    if (!old) throw notFound('Version not found')
    const row = await t.one('update pages set title=$2, body_md=$3, version=$4, updated_at=now(), updated_by=$5 where slug=$1 returning *', [cur.slug, old.title, old.bodyMd, cur.version + 1, req.user.id])
    await snapshot(t, row, req.user.id)
    return row
  })
  await audit(req, 'page.restore', 'page', pg.slug, { restored: b.version, version: pg.version })
  res.json(pg)
}))
r.delete('/pages/:slug', wrap(async (req, res) => {
  const row = await one('delete from pages where slug = $1 returning slug', [req.params.slug])
  if (!row) throw notFound('Page not found')
  await audit(req, 'page.delete', 'page', row.slug)
  res.json({ ok: true })
}))

// ---------------- audit ----------------
r.get('/audit', wrap(async (req, res) => {
  const { limit, offset } = page(req.query)
  const f = parse(z.object({ actorId: z.string().uuid().optional(), action: z.string().max(60).optional(), entity: z.string().max(40).optional(), entityId: z.string().max(60).optional(), q: z.string().max(80).optional() }), req.query)
  const p = [], where = []
  const add = (sql, v) => { p.push(v); where.push(sql.replace('?', '$' + p.length)) }
  if (f.actorId) add('actor_id = ?', f.actorId)
  if (f.action) add('action like ?', f.action.replace(/[\\%_]/g, '\\$&') + '%')
  if (f.entity) add('entity = ?', f.entity)
  if (f.entityId) add('entity_id = ?', f.entityId)
  if (f.q) add('(actor_name ilike ? or action ilike ?)'.replace('?', '$' + (p.length + 1)).replace('?', '$' + (p.length + 1)), like(f.q))
  if (req.query.from || req.query.to) { const rg = range(req.query); add('at >= ?', rg.from); add('at < ?', rg.to) }
  const w = where.length ? 'where ' + where.join(' and ') : ''
  const total = (await one(`select count(*) as n from audit_logs ${w}`, p)).n
  const items = await q(`select * from audit_logs ${w} order by id desc limit ${limit} offset ${offset}`, p)
  if (req.query.format === 'csv') return sendRows(req, res, 'audit', items)
  res.json({ items, total, limit, offset })
}))

export default r
