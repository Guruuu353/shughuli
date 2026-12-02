import { Router } from 'express'
import { z } from 'zod'
import { q, one } from '../db.js'
import { wrap, parse, invalid } from '../lib/errors.js'
import { requireAuth } from '../middleware/auth.js'
import { normalizePhone } from '../lib/phone.js'
import { topUp, shapePayment } from './payments.js'

export const mount = '/wallet'
const r = Router()
r.use(requireAuth)

r.get('/', wrap(async (req, res) => {
  const f = parse(z.object({ limit: z.coerce.number().int().min(1).max(100).default(30), offset: z.coerce.number().int().min(0).default(0) }), req.query)
  const u = await one('select wallet_balance from users where id = $1', [req.user.id])
  const ledger = await q('select id, kind, amount, balance_after, order_id, payment_id, note, created_at from ledger where user_id = $1 order by id desc limit $2 offset $3', [req.user.id, f.limit, f.offset])
  const pending = await q(`select * from payments where user_id = $1 and purpose = 'wallet_topup' and status in ('initiated','pending') and created_at > now() - interval '10 minutes' order by created_at desc`, [req.user.id])
  res.json({ balance: u.walletBalance, ledger, pendingTopups: pending.map(shapePayment) })
}))

r.post('/topup', wrap(async (req, res) => {
  const b = parse(z.object({ amount: z.coerce.number().int(), phone: z.string().optional() }), req.body)
  let phone = req.user.phone
  if (b.phone) { phone = normalizePhone(b.phone); if (!phone) throw invalid('Enter a valid M-Pesa number', { phone: 'Invalid phone' }) }
  res.status(201).json(shapePayment(await topUp(req.user, b.amount, phone)))
}))

export default r
