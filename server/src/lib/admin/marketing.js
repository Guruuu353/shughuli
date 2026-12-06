import { Router } from 'express'
import { z } from 'zod'
import { q, one, exec, tx } from '../../db.js'
import { wrap, parse, notFound, badRequest, conflict } from '../errors.js'
import { audit } from '../audit.js'
import { notify } from '../notify.js'
import { sendSms } from '../sms.js'
import { getSettings } from '../../settings.js'
import { page, idParam } from './util.js'
import { createBannerFromPromo, refundPromo, PROMO_SELECT, sweepFeatured } from '../promos.js'

const r = Router()

/* ---------------- promotions queue ---------------- */
r.get('/promos', wrap(async (req, res) => {
  await sweepFeatured()
  const f = parse(z.object({ status: z.enum(['pending', 'approved', 'rejected', 'cancelled']).optional() }), req.query)
  const p = page(req.query)
  const items = await q(`${PROMO_SELECT} where ($1::text is null or r.status = $1) order by (r.status = 'pending') desc, r.created_at desc limit $2 offset $3`, [f.status ?? null, p.limit, p.offset])
  const counts = await q(`select status, count(*)::int as n from promo_requests group by status`)
  res.json({ items, counts: Object.fromEntries(counts.map((c) => [c.status, c.n])) })
}))

r.post('/promos/:id/approve', wrap(async (req, res) => {
  const id = idParam(req.params.id)
  const b = parse(z.object({ startsAt: z.string().datetime({ offset: true }).nullable().optional(), days: z.number().int().min(1).max(90).optional() }), req.body)
  const pr = await one('select * from promo_requests where id = $1', [id])
  if (!pr) throw notFound('Promotion not found')
  if (pr.status !== 'pending') throw conflict('This request has already been handled')
  const startsAt = b.startsAt ? new Date(b.startsAt) : new Date()
  const days = b.days || pr.days
  const endsAt = new Date(startsAt.getTime() + days * 86400000)
  const row = await tx(async (t) => {
    const banner = await createBannerFromPromo(t, pr, startsAt, endsAt, req.user.id)
    return t.one(`update promo_requests set status = 'approved', days = $2, starts_at = $3, ends_at = $4, banner_id = $5, reviewed_by = $6, reviewed_at = now(), reason = null where id = $1 returning *`,
      [id, days, startsAt, endsAt, banner.id, req.user.id])
  })
  await audit(req, 'promo.approve', 'promo', id, { bannerId: row.bannerId, startsAt, endsAt })
  if (pr.requestedBy) notify(pr.requestedBy, { type: 'promo', title: 'Your promotion is approved', body: `"${pr.title}" runs for ${days} day(s) from ${startsAt.toLocaleDateString('en-KE')}.`, data: { promoId: id } })
  res.json(row)
}))

r.post('/promos/:id/reject', wrap(async (req, res) => {
  const id = idParam(req.params.id)
  const b = parse(z.object({ reason: z.string().trim().min(3, 'Give the shop a reason').max(300) }), req.body)
  const pr = await one('select * from promo_requests where id = $1', [id])
  if (!pr) throw notFound('Promotion not found')
  if (pr.status !== 'pending') throw conflict('This request has already been handled')
  const row = await tx(async (t) => {
    await refundPromo(t, pr, 'Promotion rejected: ' + b.reason)
    return t.one(`update promo_requests set status = 'rejected', reason = $2, reviewed_by = $3, reviewed_at = now() where id = $1 returning *`, [id, b.reason, req.user.id])
  })
  await audit(req, 'promo.reject', 'promo', id, { reason: b.reason, refunded: pr.paid ? pr.total : 0 })
  if (pr.requestedBy) notify(pr.requestedBy, { type: 'promo', title: 'Promotion not approved', body: `${b.reason}${pr.paid ? ' Your payment was refunded to your wallet.' : ''}`, data: { promoId: id } })
  res.json(row)
}))

// Free promo created by admin (goes live straight away, no payment).
r.post('/promos', wrap(async (req, res) => {
  const b = parse(z.object({
    title: z.string().trim().min(1).max(120), subtitle: z.string().max(200).nullable().optional(), imageUrl: z.string().max(500).nullable().optional(),
    ctaLabel: z.string().max(40).nullable().optional(), linkUrl: z.string().max(500).nullable().optional(),
    placement: z.enum(['home_hero', 'home_mid', 'explore', 'feed']), days: z.number().int().min(1).max(90),
    startsAt: z.string().datetime({ offset: true }).nullable().optional(), providerId: z.string().uuid().nullable().optional(),
  }), req.body)
  const startsAt = b.startsAt ? new Date(b.startsAt) : new Date()
  const endsAt = new Date(startsAt.getTime() + b.days * 86400000)
  const row = await tx(async (t) => {
    const pr = await t.one(`insert into promo_requests(provider_id, kind, placement, title, subtitle, image_url, cta_label, link_url, days, price_per_day, total, paid, status, starts_at, ends_at, requested_by, reviewed_by, reviewed_at)
      values ($1,'banner',$2,$3,$4,$5,$6,$7,$8,0,0,false,'approved',$9,$10,$11,$11,now()) returning *`,
      [b.providerId || null, b.placement, b.title, b.subtitle || null, b.imageUrl || null, b.ctaLabel || null, b.linkUrl || null, b.days, startsAt, endsAt, req.user.id])
    const banner = await createBannerFromPromo(t, pr, startsAt, endsAt, req.user.id)
    return t.one('update promo_requests set banner_id = $2 where id = $1 returning *', [pr.id, banner.id])
  })
  await audit(req, 'promo.create_free', 'promo', row.id, { title: b.title, placement: b.placement })
  res.status(201).json(row)
}))

/* ---------------- broadcasts ---------------- */
const CHANNELS = ['inapp', 'push', 'sms']
const flagFor = (ch) => (ch === 'inapp' ? 'push' : ch)   // in-app and push share the "app notifications" consent flag
const segSchema = z.object({
  areaId: z.string().max(60).nullable().optional(), role: z.enum(['customer', 'provider', 'rider']).nullable().optional(),
  activeDays: z.number().int().min(1).max(3650).nullable().optional(),
}).default({})

// Returns { all, optedIn, ids:[{id,phone}] } for a segment + channel. Only active, non-deleted users are ever counted.
async function audience(channel, seg) {
  const p = [seg.areaId || null, seg.role || null, seg.activeDays || null, flagFor(channel)]
  const rows = await q(
    `select u.id, u.phone, u.name,
            (u.marketing_opt_in and coalesce((u.marketing_channels ->> $4)::boolean, true)) as ok
       from users u
      where u.status = 'active'
        and ($1::text is null or u.area_id = $1)
        and ($2::text is null or $2 = any(u.roles))
        and ($3::int is null or u.last_login_at > now() - make_interval(days => $3))`, p)
  const opted = rows.filter((x) => x.ok)
  return { all: rows.length, optedIn: opted.length, excluded: rows.length - opted.length, targets: opted }
}

r.get('/broadcasts/audience', wrap(async (req, res) => {
  const channel = parse(z.enum(CHANNELS), req.query.channel || 'inapp')
  const seg = parse(segSchema, { areaId: req.query.areaId || null, role: req.query.role || null, activeDays: req.query.activeDays ? Number(req.query.activeDays) : null })
  const a = await audience(channel, seg)
  res.json({ total: a.all, optedIn: a.optedIn, excluded: a.excluded })
}))

r.get('/broadcasts', wrap(async (req, res) => {
  const p = page(req.query)
  res.json({ items: await q(`select b.*, u.name as sender from broadcasts b left join users u on u.id = b.created_by order by b.created_at desc limit $1 offset $2`, [p.limit, p.offset]) })
}))

const SMS_FOOTER = ' Reply STOP to opt out.'
r.post('/broadcasts', wrap(async (req, res) => {
  const b = parse(z.object({ title: z.string().trim().min(2).max(80), body: z.string().trim().min(2).max(600), channel: z.enum(CHANNELS), segment: segSchema }), req.body)
  const a = await audience(b.channel, b.segment)
  if (!a.targets.length) throw badRequest('Nobody in this segment has opted in to ' + b.channel + ' messages', { segment: 'Zero opted-in recipients' })
  const smsText = `${b.title}: ${b.body}`.slice(0, 600 - SMS_FOOTER.length) + SMS_FOOTER
  let sent = 0, failed = 0
  for (const u of a.targets) {
    try {
      if (b.channel === 'sms') { const s = await sendSms(u.phone, smsText); s.ok ? sent++ : failed++ }
      else { const n = await notify(u.id, { type: 'marketing', title: b.title, body: b.body, data: { marketing: true, channel: b.channel } }); n ? sent++ : failed++ }
    } catch { failed++ }
  }
  const row = await one(`insert into broadcasts(title, body, channel, segment, audience, opted_in, excluded, sent, failed, created_by) values ($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9,$10) returning *`,
    [b.title, b.body, b.channel, JSON.stringify(b.segment), a.all, a.optedIn, a.excluded, sent, failed, req.user.id])
  await audit(req, 'broadcast.send', 'broadcast', row.id, { channel: b.channel, segment: b.segment, audience: a.all, optedIn: a.optedIn, excluded: a.excluded, sent, failed })
  res.status(201).json(row)
}))

export default r
