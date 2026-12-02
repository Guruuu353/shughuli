import { Router } from 'express'
import { z } from 'zod'
import { q, one, exec } from '../db.js'
import { wrap, parse, notFound } from '../lib/errors.js'
import { requireAuth } from '../middleware/auth.js'

export const mount = '/'
const r = Router()

r.get('/pages', wrap(async (req, res) => {
  const kind = typeof req.query.kind === 'string' ? req.query.kind : null
  res.json(await q(`select slug, title, kind, version, requires_consent, updated_at from pages where published and ($1::text is null or kind = $1) order by kind, title`, [kind]))
}))

r.get('/pages/:slug', wrap(async (req, res) => {
  const p = await one('select slug, title, body_md, kind, version, requires_consent, updated_at from pages where slug = $1 and published', [req.params.slug])
  if (!p) throw notFound('Page not found')
  res.json(p)
}))

// Record acceptance of the *current* version of a document.
r.post('/consents', requireAuth, wrap(async (req, res) => {
  const { slug } = parse(z.object({ slug: z.string().trim().min(1).max(60) }), req.body)
  const p = await one('select slug, version from pages where slug = $1 and published', [slug])
  if (!p) throw notFound('Page not found')
  const row = await one('insert into consents(user_id, doc_slug, version, ip) values ($1,$2,$3,$4) returning doc_slug, version, accepted_at', [req.user.id, p.slug, p.version, req.ip || null])
  if (p.slug === 'terms-of-service') await exec('update users set terms_version = $1 where id = $2', [p.version, req.user.id])
  res.status(201).json(row)
}))

r.get('/consents', requireAuth, wrap(async (req, res) => {
  res.json(await q('select doc_slug, version, accepted_at from consents where user_id = $1 order by accepted_at desc', [req.user.id]))
}))

export default r
