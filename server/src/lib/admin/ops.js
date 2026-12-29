// Cash handling, scheduler and partner leads for the admin console.
import { Router } from 'express'
import { z } from 'zod'
import { q, one, tx } from '../../db.js'
import { wrap, parse, notFound, conflict } from '../errors.js'
import { audit } from '../audit.js'
import { notify } from '../notify.js'
import { rt } from '../realtime.js'
import { placeOrder, loadOrder } from '../orderFlow.js'
import { runSweep } from '../scheduler.js'
import { idParam } from './util.js'

const r = Router()

// ---- cash on delivery: what riders/providers hold for the platform ----
r.get('/rider-cash', wrap(async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(['owing', 'settled']).optional() }), req.query)
  const items = await q(
    `select c.id, c.order_id, c.amount, c.status, c.created_at, c.settled_at, c.note, u.name, u.phone, p.business_name, p.type
       from rider_cash c join users u on u.id = c.user_id join providers p on p.id = c.provider_id
      where ($1::text is null or c.status = $1) order by c.created_at desc limit 500`, [status || null])
  res.json({ items, total: items.length, owing: items.filter((i) => i.status === 'owing').reduce((a, i) => a + i.amount, 0) })
}))
r.post('/rider-cash/:id/settle', wrap(async (req, res) => {
  const id = parse(z.coerce.number().int().positive(), req.params.id)
  const { note } = parse(z.object({ note: z.string().trim().max(200).optional() }), req.body || {})
  const row = await one(`update rider_cash set status = 'settled', settled_at = now(), settled_by = $2, note = $3 where id = $1 and status = 'owing' returning *`, [id, req.user.id, note || null])
  if (!row) throw conflict('That cash is already settled or does not exist')
  await audit(req, 'cash.settle', 'rider_cash', id, { amount: row.amount, orderId: row.orderId, note })
  await notify(row.userId, { type: 'payment', title: 'Cash received', body: `KES ${row.amount} for order ${row.orderId} has been cleared.`, data: { orderId: row.orderId } })
  res.json(row)
}))
// An order stuck waiting for M-Pesa can be switched to cash by the office (e.g. the customer phones in).
r.post('/orders/:id/cash', wrap(async (req, res) => {
  const o = await loadOrder(String(req.params.id).toUpperCase())
  if (!o) throw notFound('Order not found')
  if (o.status !== 'pending_payment') throw conflict('Only orders still waiting for payment can be switched to cash')
  await tx(async (t) => {
    await t.exec(`update orders set pay_method = 'cash', updated_at = now() where id = $1`, [o.id])
    await t.exec(`update payments set status = 'cancelled', updated_at = now() where order_id = $1 and status in ('initiated','pending')`, [o.id])
  })
  await placeOrder(o.id, { payStatus: 'cod', actor: req.user })
  await audit(req, 'order.cash', 'order', o.id, { total: o.total })
  await notify(o.customerId, { type: 'payment', title: 'Pay cash on delivery', body: `Order ${o.id}: pay KES ${o.total} to your rider.`, data: { orderId: o.id } })
  rt.order(o.id, 'order:update', { id: o.id, status: 'placed' })
  res.json({ ok: true })
}))

// What the admin studio needs to make and publish a design on behalf of a business.
r.get('/studio-kit/:id', wrap(async (req, res) => {
  const id = parse(z.string().uuid(), req.params.id)
  const p = await one('select id, type, categories, business_name, logo_url, phone, whatsapp from providers where id = $1', [id])
  if (!p) throw notFound('Business not found')
  const items = await q('select id, name, price, unit, image_url from provider_items where provider_id = $1 and available order by (image_url is not null) desc, featured desc, sales_count desc, sort, name limit 60', [id])
  res.json({ provider: { id: p.id, type: p.type, categories: p.categories || [], name: p.businessName, logoUrl: p.logoUrl, phone: p.phone || p.whatsapp || '' }, topItems: items, link: `/p/${p.id}?ref=shop` })
}))

r.post('/scheduler/run', wrap(async (_req, res) => res.json(await runSweep())))

// ---- businesses we want to bring on board ----
const lead = z.object({
  name: z.string().trim().min(2, 'Enter the business name').max(120), type: z.string().trim().min(2).max(60),
  area: z.string().trim().max(80).optional(), phone: z.string().trim().max(20).optional(), notes: z.string().trim().max(600).optional(),
  status: z.enum(['new', 'contacted', 'interested', 'onboarded', 'declined']).default('new'),
})
r.get('/leads', wrap(async (_req, res) => res.json({ items: await q('select * from partner_leads order by status, type, name limit 500') })))
r.post('/leads', wrap(async (req, res) => {
  const b = parse(lead, req.body)
  res.status(201).json(await one('insert into partner_leads(name,type,area,phone,notes,status) values ($1,$2,$3,$4,$5,$6) returning *', [b.name, b.type, b.area || null, b.phone || null, b.notes || null, b.status]))
}))
r.patch('/leads/:id', wrap(async (req, res) => {
  const b = parse(lead.partial(), req.body)
  const row = await one(`update partner_leads set name = coalesce($2,name), type = coalesce($3,type), area = coalesce($4,area), phone = coalesce($5,phone), notes = coalesce($6,notes), status = coalesce($7,status), updated_at = now() where id = $1 returning *`,
    [idParam(req.params.id), b.name ?? null, b.type ?? null, b.area ?? null, b.phone ?? null, b.notes ?? null, req.body.status ? b.status : null])
  if (!row) throw notFound('Lead not found')
  res.json(row)
}))
r.delete('/leads/:id', wrap(async (req, res) => {
  await one('delete from partner_leads where id = $1 returning id', [idParam(req.params.id)])
  res.json({ ok: true })
}))

export default r
