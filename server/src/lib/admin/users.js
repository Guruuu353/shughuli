import { Router } from 'express'
import { z } from 'zod'
import { q, one, tx } from '../../db.js'
import { wrap, parse, notFound, badRequest, conflict } from '../errors.js'
import { audit } from '../audit.js'
import { notify } from '../notify.js'
import { rt } from '../realtime.js'
import { page, idParam, like, sendRows } from './util.js'

const r = Router()
const ROLES = ['customer', 'provider', 'rider', 'admin']
const SAFE = `u.id, u.name, u.phone, u.email, u.roles, u.status, u.avatar_url, u.lang, u.area_id, u.phone_verified, u.location_consent,
  u.wallet_balance, u.last_login_at, u.last_location_at, u.created_at`

r.get('/users', wrap(async (req, res) => {
  const { limit, offset } = page(req.query)
  const f = parse(z.object({ q: z.string().max(80).optional(), role: z.enum(ROLES).optional(), status: z.enum(['active', 'suspended', 'deleted']).optional() }), req.query)
  const where = [], p = []
  if (f.q) { p.push(like(f.q)); where.push(`(u.name ilike $${p.length} or u.phone like $${p.length} or u.email ilike $${p.length})`) }
  if (f.role) { p.push(f.role); where.push(`$${p.length} = any(u.roles)`) }
  if (f.status) { p.push(f.status); where.push(`u.status = $${p.length}`) }
  const w = where.length ? 'where ' + where.join(' and ') : ''
  const total = (await one(`select count(*) as n from users u ${w}`, p)).n
  const items = await q(`select ${SAFE} from users u ${w} order by u.created_at desc limit ${limit} offset ${offset}`, p)
  if (req.query.format === 'csv') return sendRows(req, res, 'users', items.map(({ roles, ...x }) => ({ ...x, roles: roles.join('|') })))
  res.json({ items, total, limit, offset })
}))

r.get('/users/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id)
  const user = await one(`select ${SAFE}, u.marketing_opt_in, u.terms_version, u.last_lat, u.last_lng, u.deletion_requested_at from users u where u.id = $1`, [id])
  if (!user) throw notFound('User not found')
  const [provider, orders, ledger, consents, addresses] = await Promise.all([
    one('select id, type, business_name, status, tier, rating_avg, jobs_done from providers where user_id = $1', [id]),
    q('select id, status, total, category_id, created_at from orders where customer_id = $1 order by created_at desc limit 20', [id]),
    q('select * from ledger where user_id = $1 order by id desc limit 20', [id]),
    q('select doc_slug, version, accepted_at from consents where user_id = $1 order by accepted_at desc', [id]),
    q('select id, label, area_id, landmark from addresses where user_id = $1', [id]),
  ])
  res.json({ ...user, provider, orders, ledger, consents, addresses })
}))

const patchSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  email: z.string().email().nullable().optional(),
  roles: z.array(z.enum(ROLES)).min(1).optional(),
  status: z.enum(['active', 'suspended']).optional(),
  reason: z.string().max(300).optional(),
  walletAdjust: z.object({ amount: z.number().int().refine((n) => n !== 0, 'Amount cannot be zero').refine((n) => Math.abs(n) <= 1_000_000, 'Too large'), note: z.string().trim().min(3).max(200) }).optional(),
}).strict()

r.patch('/users/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id)
  const b = parse(patchSchema, req.body)
  const isSelf = id === req.user.id
  if (isSelf && ((b.roles && !b.roles.includes('admin')) || b.status === 'suspended')) throw badRequest('You cannot demote or block yourself')
  const result = await tx(async (t) => {
    const cur = await t.one('select * from users where id = $1 for update', [id])
    if (!cur) throw notFound('User not found')
    if (cur.status === 'deleted') throw conflict('User is deleted')
    const roles = b.roles ? [...new Set(['customer', ...b.roles])] : cur.roles
    const upd = await t.one('update users set name = coalesce($2, name), email = case when $3::boolean then $4 else email end, roles = $5, status = coalesce($6, status), updated_at = now() where id = $1 returning *',
      [id, b.name ?? null, b.email !== undefined, b.email ?? null, roles, b.status ?? null])
    let ledger = null
    if (b.walletAdjust) {
      const nb = Number(upd.walletBalance) + b.walletAdjust.amount
      if (nb < 0) throw conflict('Adjustment would make the wallet negative')
      await t.exec('update users set wallet_balance = $2 where id = $1', [id, nb])
      ledger = await t.one(`insert into ledger(user_id, kind, amount, balance_after, note) values ($1,'adjustment',$2,$3,$4) returning *`, [id, b.walletAdjust.amount, nb, b.walletAdjust.note])
      upd.walletBalance = nb
    }
    return { before: cur, after: upd, ledger }
  })
  const { before, after, ledger } = result
  if (b.roles && JSON.stringify([...before.roles].sort()) !== JSON.stringify([...after.roles].sort())) await audit(req, 'user.roles', 'user', id, { from: before.roles, to: after.roles })
  if (b.status && b.status !== before.status) {
    await audit(req, b.status === 'suspended' ? 'user.block' : 'user.unblock', 'user', id, { reason: b.reason || null })
    await notify(id, { type: 'account', title: b.status === 'suspended' ? 'Account suspended' : 'Account restored', body: b.reason || null })
  }
  if (b.name || b.email !== undefined) await audit(req, 'user.update', 'user', id, { name: b.name, email: b.email })
  if (ledger) {
    await audit(req, 'wallet.adjust', 'user', id, { amount: b.walletAdjust.amount, note: b.walletAdjust.note, balanceAfter: ledger.balanceAfter })
    await notify(id, { type: 'wallet', title: 'Wallet adjusted', body: `${b.walletAdjust.amount > 0 ? '+' : ''}KES ${b.walletAdjust.amount} — ${b.walletAdjust.note}` })
    rt.user(id, 'wallet:update', { balance: ledger.balanceAfter })
  }
  const { passwordHash, ...safe } = after
  res.json(safe)
}))

// ---------------- providers ----------------
const PROVIDER_ROLE = { shop: 'provider', laundry: 'provider', service: 'provider', rider: 'rider', mover: 'rider' }

r.get('/providers', wrap(async (req, res) => {
  const { limit, offset } = page(req.query)
  const f = parse(z.object({
    status: z.enum(['draft', 'pending', 'approved', 'rejected', 'suspended']).optional(),
    type: z.enum(['shop', 'laundry', 'service', 'rider', 'mover']).optional(), q: z.string().max(80).optional(),
  }), req.query)
  const where = [], p = []
  if (f.status) { p.push(f.status); where.push(`pr.status = $${p.length}`) }
  if (f.type) { p.push(f.type); where.push(`pr.type = $${p.length}`) }
  if (f.q) { p.push(like(f.q)); where.push(`(pr.business_name ilike $${p.length} or u.name ilike $${p.length} or u.phone like $${p.length})`) }
  const w = where.length ? 'where ' + where.join(' and ') : ''
  const total = (await one(`select count(*) as n from providers pr join users u on u.id = pr.user_id ${w}`, p)).n
  const items = await q(
    `select pr.id, pr.user_id, pr.type, pr.business_name, pr.status, pr.tier, pr.verified, pr.online, pr.area_id, pr.rating_avg, pr.rating_count, pr.jobs_done,
            pr.submitted_at, pr.approved_at, pr.rejection_reason, pr.created_at, u.name as owner_name, u.phone as owner_phone
       from providers pr join users u on u.id = pr.user_id ${w}
      order by (pr.status = 'pending') desc, coalesce(pr.submitted_at, pr.created_at) desc limit ${limit} offset ${offset}`, p)
  res.json({ items, total, limit, offset })
}))

r.get('/providers/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id)
  const pr = await one('select pr.*, u.name as owner_name, u.phone as owner_phone, u.email as owner_email from providers pr join users u on u.id = pr.user_id where pr.id = $1', [id])
  if (!pr) throw notFound('Provider not found')
  const stats = await one(`select count(*) as orders, coalesce(sum(provider_earning + rider_earning),0) as earnings from orders where (provider_id = $1 or rider_id = $1) and status = 'delivered'`, [id])
  res.json({ ...pr, stats })
}))

async function decide(req, res, action) {
  const id = idParam(req.params.id)
  const b = parse(z.object({ reason: action === 'approve' ? z.string().max(300).optional() : z.string().trim().min(3, 'A reason is required').max(300) }), req.body)
  const pr = await tx(async (t) => {
    const cur = await t.one('select * from providers where id = $1 for update', [id])
    if (!cur) throw notFound('Provider not found')
    const okFrom = { approve: ['pending', 'rejected', 'suspended'], reject: ['pending'], suspend: ['approved'] }[action]
    if (!okFrom.includes(cur.status)) throw conflict(`Cannot ${action} a provider whose status is ${cur.status}`)
    const out = action === 'approve'
      ? await t.one(`update providers set status='approved', verified=true, rejection_reason=null, approved_at=now(), approved_by=$2, updated_at=now() where id=$1 returning *`, [id, req.user.id])
      : action === 'reject'
        ? await t.one(`update providers set status='rejected', rejection_reason=$2, updated_at=now() where id=$1 returning *`, [id, b.reason])
        : await t.one(`update providers set status='suspended', rejection_reason=$2, online=false, accepting_orders=false, updated_at=now() where id=$1 returning *`, [id, b.reason])
    if (action === 'approve') {
      await t.exec(`update users set roles = (select array_agg(distinct x) from unnest(roles || $2::text[]) x), updated_at = now() where id = $1`, [cur.userId, ['customer', PROVIDER_ROLE[cur.type]]])
      await t.exec('update providers set accepting_orders = true where id = $1', [id])
    }
    return out
  })
  await audit(req, 'provider.' + action, 'provider', id, { reason: b.reason || null, type: pr.type })
  const msgs = {
    approve: ['Application approved', `Congratulations! ${pr.businessName} is now live on Shughuli.`],
    reject: ['Application not approved', `Reason: ${b.reason}. You can update your details and re-apply.`],
    suspend: ['Account suspended', `Your provider account was suspended. Reason: ${b.reason}`],
  }[action]
  await notify(pr.userId, { type: 'provider_' + action, title: msgs[0], body: msgs[1], data: { providerId: id } })
  res.json(pr)
}
for (const a of ['approve', 'reject', 'suspend']) r.post(`/providers/:id/${a}`, wrap((req, res) => decide(req, res, a)))

export default r
