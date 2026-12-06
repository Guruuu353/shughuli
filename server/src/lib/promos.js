import { q, exec } from '../db.js'

export const PROMO_SELECT = `select r.*, pr.business_name as provider_name, pr.logo_url as provider_logo,
    coalesce(s.impressions,0)::int as impressions, coalesce(s.clicks,0)::int as clicks
  from promo_requests r left join providers pr on pr.id = r.provider_id
  left join (select banner_id, sum(impressions) as impressions, sum(clicks) as clicks from banner_stats group by banner_id) s on s.banner_id = r.banner_id`

// Creates the active banner for an approved promotion (uses the existing banners table).
export async function createBannerFromPromo(t, pr, startsAt, endsAt, userId) {
  const link = pr.linkUrl || (pr.providerId ? `/p/${pr.providerId}${pr.itemId ? '?item=' + pr.itemId : ''}` : null)
  const banner = await t.one(
    `insert into banners(provider_id, title, subtitle, image_url, cta_label, link_url, placement, starts_at, ends_at, status, price_paid, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'active',$10,$11) returning *`,
    [pr.providerId, pr.title, pr.subtitle, pr.imageUrl, pr.ctaLabel || 'View', link, pr.placement, startsAt, endsAt, pr.paid ? pr.total : 0, userId])
  if (pr.kind === 'featured' && pr.itemId) await t.exec('update provider_items set featured = true where id = $1', [pr.itemId])
  return banner
}

export async function refundPromo(t, pr, note) {
  if (!pr.paid || !pr.total || !pr.requestedBy) return
  const u = await t.one('update users set wallet_balance = wallet_balance + $1 where id = $2 returning wallet_balance', [pr.total, pr.requestedBy])
  await t.exec(`insert into ledger(user_id, kind, amount, balance_after, note) values ($1,'promotion_refund',$2,$3,$4)`, [pr.requestedBy, pr.total, u.walletBalance, note])
  await t.exec('update promo_requests set paid = false where id = $1', [pr.id])
}

// Lazily end finished promotions (featured flag off, banner ended). Cheap; called before listings.
export async function sweepFeatured() {
  const done = await q(`select r.id, r.item_id, r.banner_id, r.kind from promo_requests r where r.status = 'approved' and r.ends_at < now() and r.banner_id is not null
     and exists (select 1 from banners b where b.id = r.banner_id and b.status = 'active')`)
  for (const d of done) {
    await exec(`update banners set status = 'ended' where id = $1`, [d.bannerId])
    if (d.kind === 'featured' && d.itemId) await exec('update provider_items set featured = false where id = $1', [d.itemId])
  }
}
