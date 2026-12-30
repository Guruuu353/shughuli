import { Router } from 'express'
import { z } from 'zod'
import { q, one, exec } from '../db.js'
import { wrap, parse, notFound, forbidden, conflict, badRequest } from '../lib/errors.js'
import { requireAuth } from '../middleware/auth.js'
import { getSettings } from '../settings.js'
import { notify } from '../lib/notify.js'
import { rt, getIo } from '../lib/realtime.js'
import { addLiveMessage } from '../lib/liveChat.js'

export const mount = '/live'
const r = Router()

const SESSION = `select s.id, s.title, s.transport, s.embed_url, s.status, s.product_ids, s.started_at, s.ended_at, s.peak_viewers, s.viewers_now, s.likes_count,
  json_build_object('id', pr.id, 'name', pr.business_name, 'logoUrl', pr.logo_url, 'userId', pr.user_id) as provider
  from live_sessions s join providers pr on pr.id = s.provider_id`

r.get('/', wrap(async (_req, res) => {
  const items = await q(`${SESSION} where s.status = 'live' order by s.viewers_now desc, s.started_at desc limit 50`)
  res.json({ items })
}))

// WebRTC ICE servers from settings group `live` (default: Google STUN). Real mobile networks need a TURN server here.
export async function iceServers() {
  const { live } = await getSettings()
  const out = []
  if (live.stunUrls?.length) out.push({ urls: live.stunUrls })
  if (live.turnUrls?.length) out.push({ urls: live.turnUrls, username: live.turnUsername || undefined, credential: live.turnCredential || undefined })
  return out
}
r.get('/ice', wrap(async (_req, res) => res.json({ iceServers: await iceServers() })))

r.get('/:id', wrap(async (req, res) => {
  const id = parse(z.string().uuid(), req.params.id)
  const s = await one(`${SESSION} where s.id = $1`, [id])
  if (!s) throw notFound('Live session not found')
  const messages = await q('select id, user_id, name, text, media_url, at from live_messages where live_id = $1 order by id desc limit 50', [id])
  res.json({ ...s, messages: messages.reverse() })
}))

r.post('/start', requireAuth, wrap(async (req, res) => {
  const st = await getSettings()
  if (!st.flags.liveEnabled) throw forbidden('Live streaming is currently disabled')
  const pr = await one(`select id, business_name, status from providers where user_id = $1`, [req.user.id])
  if (!pr || pr.status !== 'approved') throw forbidden('Only approved providers can go live')
  const b = parse(z.object({
    title: z.string().trim().min(2, 'Add a title').max(120),
    transport: z.enum(['webrtc', 'embed']).default('webrtc'),
    embedUrl: z.string().trim().url().max(500).nullable().optional(),
    productIds: z.array(z.string().uuid()).max(20).default([]),
  }).refine((x) => x.transport !== 'embed' || x.embedUrl, { message: 'Embed streams need a URL', path: ['embedUrl'] }), req.body)
  if (await one(`select 1 as x from live_sessions where provider_id = $1 and status = 'live'`, [pr.id])) throw conflict('You are already live. End that session first.')
  const s = await one(
    `insert into live_sessions(provider_id, title, transport, embed_url, product_ids, status, started_at) values ($1,$2,$3,$4,$5,'live',now()) returning id`,
    [pr.id, b.title, b.transport, b.transport === 'embed' ? b.embedUrl : null, b.productIds])
  const followers = await q('select user_id from follows where provider_id = $1 limit 500', [pr.id])
  for (const f of followers) notify(f.userId, { type: 'live_started', title: `${pr.businessName} is live`, body: b.title, data: { liveId: s.id } })
  const full = await one(`${SESSION} where s.id = $1`, [s.id])
  rt.room('feed', 'live:started', { id: s.id, title: b.title })
  res.status(201).json(full)
}))

r.post('/:id/end', requireAuth, wrap(async (req, res) => {
  const id = parse(z.string().uuid(), req.params.id)
  const s = await one(`select s.id, s.status, pr.user_id from live_sessions s join providers pr on pr.id = s.provider_id where s.id = $1`, [id])
  if (!s) throw notFound('Live session not found')
  if (s.userId !== req.user.id && !req.user.roles.includes('admin')) throw forbidden()
  if (s.status === 'ended') return res.json(await one(`${SESSION} where s.id = $1`, [id]))
  await exec(`update live_sessions set status = 'ended', ended_at = now(), viewers_now = 0 where id = $1`, [id])
  rt.live(id, 'live:ended', { id })
  getIo()?.in(`live:${id}`).socketsLeave(`live:${id}`)
  res.json(await one(`${SESSION} where s.id = $1`, [id]))
}))

r.post('/:id/message', requireAuth, wrap(async (req, res) => {
  const id = parse(z.string().uuid(), req.params.id)
  const b = parse(z.object({ text: z.string().trim().max(300).default(''), mediaUrl: z.string().max(500).nullable().optional() }), req.body)
  const s = await one(`select status from live_sessions where id = $1`, [id])
  if (!s) throw notFound('Live session not found')
  if (s.status !== 'live') throw badRequest('This live session has ended')
  const m = await addLiveMessage(id, req.user, b)
  if (!m) throw badRequest('Write something or attach a picture')
  res.status(201).json(m)
}))

// the host (or an admin) can take a chat message down
r.delete('/:id/messages/:mid', requireAuth, wrap(async (req, res) => {
  const id = parse(z.string().uuid(), req.params.id)
  const mid = parse(z.coerce.number().int().positive(), req.params.mid)
  const s = await one(`select pr.user_id from live_sessions s join providers pr on pr.id = s.provider_id where s.id = $1`, [id])
  if (!s) throw notFound('Live session not found')
  if (s.userId !== req.user.id && !req.user.roles.includes('admin')) throw forbidden()
  await exec('delete from live_messages where id = $1 and live_id = $2', [mid, id])
  rt.live(id, 'live:message-removed', { id, messageId: mid })
  res.json({ ok: true })
}))

export default r
