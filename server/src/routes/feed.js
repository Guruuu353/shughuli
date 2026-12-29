import { Router } from 'express'
import { z } from 'zod'
import { q, one, tx, exec } from '../db.js'
import { wrap, parse, notFound, forbidden, badRequest } from '../lib/errors.js'
import { requireAuth } from '../middleware/auth.js'
import { notify } from '../lib/notify.js'

// Mounted at '/' with full paths, so auth is applied per route (never r.use).
export const mount = '/'
const r = Router()

const POST_SQL = (uidParam) => `
  select p.id, p.type, p.text, p.media_url, p.poster_url, p.duration_s, p.category_id, p.item_id, p.offer_price, p.expires_at,
         p.likes_count, p.comments_count, p.shares_count, p.views_count, p.taps_count, p.pinned, p.created_at,
         (select count(*)::int from follows fc where fc.provider_id = p.provider_id) as followers,
         json_build_object('id', pr.id, 'name', pr.business_name, 'logoUrl', pr.logo_url, 'type', pr.type, 'verified', pr.verified, 'rating', pr.rating_avg) as provider,
         ${uidParam ? `exists(select 1 from post_likes l where l.post_id = p.id and l.user_id = ${uidParam})` : 'false'} as liked,
         ${uidParam ? `exists(select 1 from follows f where f.provider_id = p.provider_id and f.user_id = ${uidParam})` : 'false'} as following
    from posts p join providers pr on pr.id = p.provider_id`

r.get('/feed', wrap(async (req, res) => {
  const f = parse(z.object({
    type: z.enum(['video', 'offer', 'tip', 'update', 'live']).optional(),
    cursor: z.string().datetime().optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    following: z.enum(['1', 'true']).optional(),
  }), req.query)
  const uid = req.user?.id || null
  const params = [uid]
  const where = [`p.status = 'active'`, `pr.status = 'approved'`, `(p.expires_at is null or p.expires_at > now())`]
  if (f.type) { params.push(f.type); where.push(`p.type = $${params.length}`) }
  if (f.cursor) { params.push(f.cursor); where.push(`p.created_at < $${params.length}`) }
  if (f.following && uid) where.push(`exists(select 1 from follows ff where ff.provider_id = p.provider_id and ff.user_id = $1)`)
  params.push(f.limit + 1)
  const rows = await q(`${POST_SQL('$1::uuid')} where ${where.join(' and ')} order by p.pinned desc, p.created_at desc limit $${params.length}`, params)
  const more = rows.length > f.limit
  const items = rows.slice(0, f.limit)
  res.json({ items, nextCursor: more ? new Date(items[items.length - 1].createdAt).toISOString() : null })
}))

const postBody = z.object({
  type: z.enum(['video', 'offer', 'tip', 'update']),
  text: z.string().trim().max(2000).default(''),
  mediaUrl: z.string().trim().url().max(500).nullable().optional(),
  posterUrl: z.string().trim().url().max(500).nullable().optional(),
  durationS: z.number().int().min(0).max(3600).nullable().optional(),
  categoryId: z.string().max(40).nullable().optional(),
  itemId: z.string().uuid().nullable().optional(),
  offerPrice: z.number().int().min(0).nullable().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
}).refine((b) => b.text || b.mediaUrl, { message: 'Add some text or media', path: ['text'] })
  .refine((b) => b.type !== 'video' || b.mediaUrl, { message: 'A video post needs a video', path: ['mediaUrl'] })
  .refine((b) => b.type !== 'offer' || b.offerPrice != null, { message: 'Offers need a price', path: ['offerPrice'] })

r.post('/posts', requireAuth, wrap(async (req, res) => {
  const pr = await one(`select id, status from providers where user_id = $1`, [req.user.id])
  if (!pr || pr.status !== 'approved') throw forbidden('Only approved providers can post')
  const b = parse(postBody, req.body)
  if (b.itemId && !(await one('select 1 as x from provider_items where id = $1 and provider_id = $2', [b.itemId, pr.id]))) throw badRequest('That item is not yours')
  const row = await one(
    `insert into posts(provider_id, type, text, media_url, poster_url, duration_s, category_id, item_id, offer_price, expires_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
    [pr.id, b.type, b.text, b.mediaUrl || null, b.posterUrl || null, b.durationS ?? null, b.categoryId || null, b.itemId || null, b.offerPrice ?? null, b.expiresAt || null])
  res.status(201).json(await one(`${POST_SQL('$2::uuid')} where p.id = $1`, [row.id, req.user.id]))
}))

r.get('/posts/:id', wrap(async (req, res) => {
  const id = parse(z.string().uuid(), req.params.id)
  const p = await one(`${POST_SQL('$2::uuid')} where p.id = $1 and p.status = 'active'`, [id, req.user?.id || null])
  if (!p) throw notFound('Post not found')
  exec('update posts set views_count = views_count + 1 where id = $1', [id]).catch(() => {})
  res.json(p)
}))

r.delete('/posts/:id', requireAuth, wrap(async (req, res) => {
  const id = parse(z.string().uuid(), req.params.id)
  const p = await one('select p.id, pr.user_id from posts p join providers pr on pr.id = p.provider_id where p.id = $1', [id])
  if (!p) throw notFound('Post not found')
  if (p.userId !== req.user.id && !req.user.roles.includes('admin')) throw forbidden()
  await exec(`update posts set status = 'removed' where id = $1`, [id])
  res.json({ ok: true })
}))

async function activePost(id) {
  const p = await one(`select p.id, p.provider_id, pr.user_id as owner_id from posts p join providers pr on pr.id = p.provider_id where p.id = $1 and p.status = 'active'`, [id])
  if (!p) throw notFound('Post not found')
  return p
}

r.post('/posts/:id/like', requireAuth, wrap(async (req, res) => {
  const id = parse(z.string().uuid(), req.params.id)
  await activePost(id)
  const out = await tx(async ({ one: o, exec: e }) => {
    const del = await e('delete from post_likes where post_id = $1 and user_id = $2', [id, req.user.id])
    let liked = false
    if (del.rowCount === 0) { await e('insert into post_likes(post_id, user_id) values ($1,$2) on conflict do nothing', [id, req.user.id]); liked = true }
    const row = await o('update posts set likes_count = (select count(*) from post_likes where post_id = $1) where id = $1 returning likes_count', [id])
    return { liked, likesCount: row.likesCount }
  })
  res.json(out)
}))

r.get('/posts/:id/comments', wrap(async (req, res) => {
  const id = parse(z.string().uuid(), req.params.id)
  const f = parse(z.object({ cursor: z.string().datetime().optional(), limit: z.coerce.number().int().min(1).max(100).default(30) }), req.query)
  await activePost(id)
  const params = [id]
  let w = ''
  if (f.cursor) { params.push(f.cursor); w = `and c.created_at > $2` }
  params.push(f.limit + 1)
  const rows = await q(
    `select c.id, c.text, c.created_at, c.parent_id, c.likes_count, json_build_object('id', u.id, 'name', u.name, 'avatarUrl', u.avatar_url) as author,
            exists(select 1 from comment_likes cl where cl.comment_id = c.id and cl.user_id = $${params.length + 1}::uuid) as liked
       from post_comments c join users u on u.id = c.user_id
      where c.post_id = $1 and c.status = 'visible' ${w} order by c.created_at asc limit $${params.length}`, [...params, req.user?.id || null])
  const items = rows.slice(0, f.limit)
  res.json({ items, nextCursor: rows.length > f.limit ? new Date(items[items.length - 1].createdAt).toISOString() : null })
}))

r.post('/posts/:id/comments', requireAuth, wrap(async (req, res) => {
  const id = parse(z.string().uuid(), req.params.id)
  const b = parse(z.object({ text: z.string().trim().min(1, 'Write a comment').max(500), parentId: z.string().uuid().nullable().optional() }), req.body)
  const p = await activePost(id)
  let parent = null
  if (b.parentId) {
    parent = await one(`select id, parent_id, user_id from post_comments where id = $1 and post_id = $2 and status = 'visible'`, [b.parentId, id])
    if (!parent) throw notFound('That comment is gone')
  }
  // one level of threading: a reply to a reply joins the same thread
  const threadId = parent ? parent.parentId || parent.id : null
  const c = await tx(async ({ one: o }) => {
    const c = await o('insert into post_comments(post_id, user_id, text, parent_id) values ($1,$2,$3,$4) returning id, text, created_at, parent_id, likes_count', [id, req.user.id, b.text, threadId])
    await o('update posts set comments_count = comments_count + 1 where id = $1 returning id', [id])
    return c
  })
  if (parent && parent.userId !== req.user.id) notify(parent.userId, { type: 'comment_reply', title: `${req.user.name} replied to you`, body: b.text.slice(0, 100), data: { postId: id } })
  if (p.ownerId !== req.user.id && p.ownerId !== parent?.userId) notify(p.ownerId, { type: 'post_comment', title: 'New comment on your post', body: b.text.slice(0, 100), data: { postId: id } })
  res.status(201).json({ ...c, author: { id: req.user.id, name: req.user.name, avatarUrl: req.user.avatarUrl } })
}))

r.post('/comments/:id/like', requireAuth, wrap(async (req, res) => {
  const id = parse(z.string().uuid(), req.params.id)
  if (!(await one(`select 1 as x from post_comments where id = $1 and status = 'visible'`, [id]))) throw notFound('Comment not found')
  const del = await exec('delete from comment_likes where comment_id = $1 and user_id = $2', [id, req.user.id])
  if (del.rowCount === 0) await exec('insert into comment_likes(comment_id, user_id) values ($1,$2) on conflict do nothing', [id, req.user.id])
  const row = await one('update post_comments set likes_count = (select count(*) from comment_likes where comment_id = $1) where id = $1 returning likes_count', [id])
  res.json({ liked: del.rowCount === 0, likesCount: row.likesCount })
}))

// "Taps": quick repeat appreciation, batched by the app.
r.post('/posts/:id/tap', requireAuth, wrap(async (req, res) => {
  const id = parse(z.string().uuid(), req.params.id)
  const { n } = parse(z.object({ n: z.coerce.number().int().min(1).max(50) }), req.body)
  await activePost(id)
  const row = await one('update posts set taps_count = taps_count + $2 where id = $1 returning taps_count', [id, n])
  res.json({ tapsCount: row.tapsCount })
}))

r.post('/posts/:id/report', requireAuth, wrap(async (req, res) => {
  const id = parse(z.string().uuid(), req.params.id)
  const b = parse(z.object({ reason: z.string().trim().min(3, 'Tell us what is wrong').max(500), commentId: z.string().uuid().optional() }), req.body)
  await activePost(id)
  if (b.commentId && !(await one('select 1 as x from post_comments where id = $1 and post_id = $2', [b.commentId, id]))) throw notFound('Comment not found')
  await exec(`insert into post_reports(post_id, comment_id, reporter_id, reason) values ($1,$2,$3,$4) on conflict do nothing`, [b.commentId ? null : id, b.commentId || null, req.user.id, b.reason])
  res.status(201).json({ ok: true })
}))

r.post('/follow/:providerId', requireAuth, wrap(async (req, res) => {
  const pid = parse(z.string().uuid(), req.params.providerId)
  const pr = await one(`select id, user_id from providers where id = $1 and status = 'approved'`, [pid])
  if (!pr) throw notFound('Provider not found')
  if (pr.userId === req.user.id) throw badRequest('You cannot follow yourself')
  const del = await exec('delete from follows where user_id = $1 and provider_id = $2', [req.user.id, pid])
  let following = false
  if (del.rowCount === 0) { await exec('insert into follows(user_id, provider_id) values ($1,$2) on conflict do nothing', [req.user.id, pid]); following = true }
  const c = await one('select count(*)::int as n from follows where provider_id = $1', [pid])
  res.json({ following, followers: c.n })
}))

export default r
