import { Router } from 'express'
import { q, one } from '../../db.js'
import { wrap } from '../errors.js'
import { range, sendRows } from './util.js'

const r = Router()
const PAID = `o.status not in ('cancelled','pending_payment')`

r.get('/stats', wrap(async (req, res) => {
  const { from, to } = range(req.query)
  const p = [from, to]
  const totals = await one(
    `select count(*) filter (where status <> 'pending_payment') as orders,
            count(*) filter (where status = 'delivered') as delivered,
            count(*) filter (where status = 'cancelled') as cancelled,
            count(*) filter (where status in ('placed','accepted','ready','assigned','picked_up','on_the_way')) as active,
            coalesce(sum(total) filter (where status not in ('cancelled','pending_payment')), 0) as gmv,
            coalesce(sum(platform_fee) filter (where status = 'delivered'), 0) as revenue,
            coalesce(sum(rider_earning) filter (where status = 'delivered'), 0) as rider_earnings,
            coalesce(sum(provider_earning) filter (where status = 'delivered'), 0) as provider_earnings,
            count(distinct customer_id) filter (where status <> 'pending_payment') as active_customers,
            count(distinct rider_id) filter (where status <> 'pending_payment') as active_riders,
            count(distinct provider_id) filter (where status <> 'pending_payment') as active_providers
       from orders o where created_at >= $1 and created_at < $2`, p)
  const byCategory = await q(
    `select o.category_id, c.name, c.emoji, count(*) as orders, coalesce(sum(o.total),0) as gmv, coalesce(sum(o.platform_fee) filter (where o.status='delivered'),0) as revenue
       from orders o join categories c on c.id = o.category_id
      where o.created_at >= $1 and o.created_at < $2 and ${PAID} group by 1,2,3 order by gmv desc`, p)
  const byDay = await q(
    `select to_char(date_trunc('day', o.created_at at time zone 'Africa/Nairobi'), 'YYYY-MM-DD') as day, count(*) as orders,
            coalesce(sum(o.total),0) as gmv, coalesce(sum(o.platform_fee) filter (where o.status='delivered'),0) as revenue
       from orders o where o.created_at >= $1 and o.created_at < $2 and ${PAID} group by 1 order by 1`, p)
  const people = await one(
    `select (select count(*) from users where created_at >= $1 and created_at < $2) as new_users,
            (select count(*) from users where status = 'active') as total_users,
            (select count(*) from providers where status = 'approved') as approved_providers,
            (select count(*) from providers where status = 'pending') as pending_providers,
            (select count(*) from providers where type in ('rider','mover') and online and last_ping_at > now() - interval '5 minutes') as riders_online,
            (select count(*) from live_sessions where status = 'live') as live_now,
            (select count(*) from tickets where status in ('open','pending')) as open_tickets,
            (select count(*) from post_reports where status = 'open') as open_post_reports,
            (select count(*) from payouts where status in ('requested','approved')) as pending_payouts`, p)
  res.json({ from, to, ...totals, ...people, byCategory, byDay })
}))

r.get('/live-map', wrap(async (_req, res) => {
  const users = await q(
    `select id, name, roles, last_lat as lat, last_lng as lng, last_location_at as at from users
      where location_consent and status = 'active' and last_lat is not null and last_location_at > now() - interval '15 minutes'
      order by last_location_at desc limit 1000`)
  const riders = await q(
    `select pr.id, pr.user_id, pr.type, pr.business_name as name, pr.phone, pg.lat, pg.lng, pg.heading, pg.speed, pg.order_id, pg.at
       from providers pr
       join lateral (select * from rider_pings where provider_id = pr.id and at > now() - interval '10 minutes' order by at desc limit 1) pg on true
      where pr.type in ('rider','mover') and pr.online and pr.status = 'approved'`)
  const orders = await q(
    `select o.id, o.status, o.category_id, o.mode, o.total, o.pickup, o.dropoff, o.stops, o.scheduled_from, o.scheduled_to, o.rider_id, o.provider_id, o.customer_id, o.created_at,
            u.name as customer_name
       from orders o join users u on u.id = o.customer_id
      where o.status in ('placed','accepted','ready','assigned','picked_up','on_the_way') order by o.created_at desc limit 500`)
  res.json({ users, riders, orders, at: new Date().toISOString() })
}))

// ---- reports ----
const REPORTS = {
  sales: (p) => q(
    `select to_char(date_trunc('day', created_at at time zone 'Africa/Nairobi'), 'YYYY-MM-DD') as day, count(*) as orders,
            count(*) filter (where status='delivered') as delivered, count(*) filter (where status='cancelled') as cancelled,
            coalesce(sum(total) filter (where status not in ('cancelled','pending_payment')),0) as gmv,
            coalesce(sum(platform_fee) filter (where status='delivered'),0) as commission,
            coalesce(sum(rider_earning) filter (where status='delivered'),0) as rider_earnings,
            coalesce(sum(provider_earning) filter (where status='delivered'),0) as provider_earnings
       from orders where created_at >= $1 and created_at < $2 and status <> 'pending_payment' group by 1 order by 1`, p),
  providers: (p) => q(
    `select pr.id, pr.business_name, pr.type, pr.tier, count(o.id) as orders, count(o.id) filter (where o.status='delivered') as delivered,
            coalesce(sum(o.items_total) filter (where o.status='delivered'),0) as sales, coalesce(sum(o.provider_earning) filter (where o.status='delivered'),0) as earnings,
            pr.rating_avg, pr.rating_count
       from providers pr join orders o on o.provider_id = pr.id and o.created_at >= $1 and o.created_at < $2 and o.status <> 'pending_payment'
      group by pr.id order by sales desc`, p),
  riders: (p) => q(
    `select pr.id, pr.business_name as name, pr.type, count(o.id) as jobs, count(o.id) filter (where o.status='delivered') as delivered,
            coalesce(sum(o.rider_earning) filter (where o.status='delivered'),0) as earnings, coalesce(sum(o.route_km) filter (where o.status='delivered'),0) as km,
            pr.rating_avg, pr.rating_count
       from providers pr join orders o on o.rider_id = pr.id and o.created_at >= $1 and o.created_at < $2 and o.status <> 'pending_payment'
      group by pr.id order by delivered desc`, p),
  categories: (p) => q(
    `select c.id, c.name, count(o.id) as orders, count(o.id) filter (where o.status='delivered') as delivered,
            coalesce(sum(o.total) filter (where o.status not in ('cancelled','pending_payment')),0) as gmv,
            coalesce(sum(o.platform_fee) filter (where o.status='delivered'),0) as commission
       from categories c join orders o on o.category_id = c.id and o.created_at >= $1 and o.created_at < $2 and o.status <> 'pending_payment'
      group by c.id order by gmv desc`, p),
}
r.get('/reports/:kind', wrap(async (req, res, next) => {
  const fn = REPORTS[req.params.kind]
  if (!fn) return next()
  const { from, to } = range(req.query)
  sendRows(req, res, 'report-' + req.params.kind, await fn([from, to]), { from, to })
}))

export default r
