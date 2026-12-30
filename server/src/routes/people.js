// The small public card behind a name in comments, live chat and reactions.
import { Router } from 'express'
import { z } from 'zod'
import { one } from '../db.js'
import { wrap, parse, notFound } from '../lib/errors.js'
import { requireAuth } from '../middleware/auth.js'

export const mount = '/people'
const r = Router()

export const shortName = (n) => { const [a, b] = String(n || '').trim().split(/\s+/); return b ? `${a} ${b[0]}.` : a || 'Member' }

r.get('/:id', requireAuth, wrap(async (req, res) => {
  const id = parse(z.string().uuid(), req.params.id)
  const u = await one(`select u.id, u.name, u.avatar_url, u.created_at,
      (select json_build_object('id', p.id, 'name', p.business_name, 'logoUrl', p.logo_url) from providers p where p.user_id = u.id and p.status = 'approved') as business,
      (select count(*)::int from follows f where f.user_id = u.id) as following
    from users u where u.id = $1`, [id])
  if (!u) throw notFound('Person not found')
  res.json({ ...u, name: shortName(u.name) })
}))

export default r
