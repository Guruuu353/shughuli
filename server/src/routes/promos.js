import { Router } from 'express'
import { z } from 'zod'
import { q, one, tx } from '../db.js'
import { wrap, parse, notFound, forbidden, conflict, AppError } from '../lib/errors.js'
import { requireAuth } from '../middleware/auth.js'
import { getSettings } from '../settings.js'
import { audit } from '../lib/audit.js'
import { notify } from '../lib/notify.js'
import { rt } from '../lib/realtime.js'
import { PROMO_SELECT, refundPromo, sweepFeatured } from '../lib/promos.js'

// Shop promotions: request, pay from wallet, track. Approval lives in lib/admin/marketing.js.
export const mount = '/promos'
const r = Router()
r.use(requireAuth)

const provider = async (req) => {
  const p = await one(`select id, business_name, status from providers where user_id = $1`, [req.user.id])
  if (!p || p.status !== 'approved') throw forbidden('Only approved shops can run promotions')
  return p
}

r.get('/prices', wrap(async (req, res) => {
  const s = await getSettings()
  const u = await one('select wallet_balance from users where id = $1', [req.user.id])
  res.json({ prices: s.marketing.adPrices, minDays: s.marketing.minDays, maxDays: s.marketing.maxDays, enabled: s.flags.adsEnabled, walletBalance: u.walletBalance })
}))

r.get('/', wrap(async (req, res) => {
  const p = await provider(req)
  await sweepFeatured()
  res.json({ items: await q(`${PROMO_SELECT} where r.provider_id = $1 order by r.created_at desc limit 100`, [p.id]) })
}))

r.post('/', wrap(async (req, res) => {
  const p = await provider(req)
  const s = await getSettings()
  if (!s.flags.adsEnabled) throw forbidden('Promotions are switched off right now')
  const b = parse(z.object({
    kind: z.enum(['banner', 'featured']).default('banner'),
    placement: z.enum(['home_hero', 'home_mid', 'explore', 'feed']),
    title: z.string().trim().min(2, 'Add a short title').max(80), subtitle: z.string().trim().max(160).nullable().optional(),
    imageUrl: z.string().max(500).nullable().optional(), ctaLabel: z.string().trim().max(24).nullable().optional(),
    itemId: z.string().uuid().nullable().optional(), days: z.number().int().min(1).max(90),
  }).refine((x) => x.kind === 'banner' || x.itemId, { message: 'Pick the product to feature', path: ['itemId'] }), req.body)
  if (b.days < s.marketing.minDays || b.days > s.marketing.maxDays) throw new AppError(422, 'validation', `Choose between ${s.marketing.minDays} and ${s.marketing.maxDays} days`, { days: 'Out of range' })
  if (b.itemId && !(await one('select 1 as x from provider_items where id = $1 and provider_id = $2', [b.itemId, p.id]))) throw notFound('That product is not yours')
  const perDay = b.kind === 'featured' ? s.marketing.adPrices.featured : s.marketing.adPrices[b.placement]
  const total = perDay * b.days
  const row = await tx(async (t) => {
    if (total > 0) {
      const u = await t.one('update users set wallet_balance = wallet_balance - $1 where id = $2 and wallet_balance >= $1 returning wallet_balance', [total, req.user.id])
      if (!u) {
        const cur = await t.one('select wallet_balance from users where id = $1', [req.user.id])
        throw new AppError(402, 'insufficient_funds', `Your wallet has KES ${cur.walletBalance}. You need KES ${total}.`,
          { total: String(total), balance: String(cur.walletBalance), shortfall: String(total - Number(cur.walletBalance)), topupUrl: '/wallet' })
      }
      await t.exec(`insert into ledger(user_id, kind, amount, balance_after, note) values ($1,'promotion',$2,$3,$4)`, [req.user.id, -total, u.walletBalance, `Promotion: ${b.title} (${b.days} days)`])
    }
    return t.one(`insert into promo_requests(provider_id, kind, placement, title, subtitle, image_url, cta_label, item_id, days, price_per_day, total, paid, requested_by)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning *`,
      [p.id, b.kind, b.placement, b.title, b.subtitle || null, b.imageUrl || null, b.ctaLabel || null, b.itemId || null, b.days, perDay, total, total > 0, req.user.id])
  })
  await audit(req, 'promo.request', 'promo', row.id, { placement: b.placement, days: b.days, total })
  const admins = await q(`select id from users where 'admin' = any(roles) and status = 'active'`)
  for (const a of admins) notify(a.id, { type: 'admin', title: 'New promotion request', body: `${p.businessName}: ${b.title}`, data: { promoId: row.id } })
  rt.admin('promo:requested', { id: row.id, name: p.businessName })
  res.status(201).json(row)
}))

r.post('/:id/cancel', wrap(async (req, res) => {
  const p = await provider(req)
  const id = parse(z.string().uuid(), req.params.id)
  const pr = await one('select * from promo_requests where id = $1 and provider_id = $2', [id, p.id])
  if (!pr) throw notFound('Promotion not found')
  if (pr.status !== 'pending') throw conflict('Only requests that are still waiting can be cancelled')
  const row = await tx(async (t) => { await refundPromo(t, pr, 'Promotion request cancelled'); return t.one(`update promo_requests set status = 'cancelled' where id = $1 returning *`, [id]) })
  await audit(req, 'promo.cancel', 'promo', id)
  res.json(row)
}))

export default r
