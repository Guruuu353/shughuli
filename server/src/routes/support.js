import { Router } from 'express'
import { z } from 'zod'
import { q, one, tx, exec } from '../db.js'
import { wrap, parse, notFound, forbidden, badRequest, invalid } from '../lib/errors.js'
import { requireAuth } from '../middleware/auth.js'
import { audit } from '../lib/audit.js'

export const mount = '/tickets'
const r = Router()
r.use(requireAuth)

const isStaff = (u) => u.roles.includes('admin')
const body = z.string().trim().min(1, 'Write a message').max(4000)
const attach = z.string().trim().url().max(500).nullable().optional()

r.post('/', wrap(async (req, res) => {
  const b = parse(z.object({
    subject: z.string().trim().min(3, 'Add a short subject').max(150), message: body,
    orderId: z.string().trim().max(20).optional(), priority: z.enum(['low', 'normal', 'high']).default('normal'), attachmentUrl: attach,
  }), req.body)
  if (b.orderId) {
    const o = await one(
      `select o.id from orders o left join providers p on p.id = o.provider_id or p.id = o.rider_id
        where o.id = $1 and (o.customer_id = $2 or p.user_id = $2)`, [b.orderId, req.user.id])
    if (!o) throw invalid('That order was not found on your account', { orderId: 'Unknown order' })
  }
  const t = await tx(async ({ one: o, exec: e }) => {
    const t = await o('insert into tickets(user_id, order_id, subject, priority) values ($1,$2,$3,$4) returning *', [req.user.id, b.orderId || null, b.subject, b.priority])
    await e('insert into ticket_messages(ticket_id, author_id, body, attachment_url) values ($1,$2,$3,$4)', [t.id, req.user.id, b.message, b.attachmentUrl || null])
    return t
  })
  await audit(req, 'ticket.create', 'ticket', t.id)
  res.status(201).json(t)
}))

r.get('/', wrap(async (req, res) => {
  const f = parse(z.object({ status: z.enum(['open', 'pending', 'resolved', 'closed']).optional(), limit: z.coerce.number().int().min(1).max(100).default(30), offset: z.coerce.number().int().min(0).default(0) }), req.query)
  res.json(await q(
    `select t.*, (select body from ticket_messages m where m.ticket_id = t.id order by created_at desc limit 1) as last_message
       from tickets t where t.user_id = $1 and ($2::text is null or t.status = $2) order by t.updated_at desc limit $3 offset $4`,
    [req.user.id, f.status || null, f.limit, f.offset]))
}))

async function load(req) {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) throw notFound('Ticket not found')
  const t = await one('select * from tickets where id = $1', [req.params.id])
  if (!t) throw notFound('Ticket not found')
  if (t.userId !== req.user.id && !isStaff(req.user)) throw notFound('Ticket not found') // do not reveal other people's tickets
  return t
}

r.get('/:id', wrap(async (req, res) => {
  const t = await load(req)
  const messages = await q(
    `select m.id, m.author_id, m.is_staff, m.body, m.attachment_url, m.created_at, case when m.is_staff then 'Shughuli support' else u.name end as author
       from ticket_messages m join users u on u.id = m.author_id where m.ticket_id = $1 order by m.created_at`, [t.id])
  res.json({ ...t, messages })
}))

r.post('/:id/messages', wrap(async (req, res) => {
  const t = await load(req)
  const b = parse(z.object({ body, attachmentUrl: attach }), req.body)
  if (t.status === 'closed') throw badRequest('This ticket is closed. Please open a new one.')
  const staff = isStaff(req.user) && t.userId !== req.user.id
  const m = await tx(async ({ one: o, exec: e }) => {
    const m = await o('insert into ticket_messages(ticket_id, author_id, is_staff, body, attachment_url) values ($1,$2,$3,$4,$5) returning *', [t.id, req.user.id, staff, b.body, b.attachmentUrl || null])
    // customer reply reopens a resolved ticket; staff reply marks it pending (awaiting customer)
    await e('update tickets set updated_at = now(), status = case when $2 then (case when status = \'open\' then \'pending\' else status end) when status in (\'resolved\',\'pending\') then \'open\' else status end where id = $1', [t.id, staff])
    return m
  })
  res.status(201).json(m)
}))

export default r
