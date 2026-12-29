import { one, exec } from '../db.js'

// Live rooms: live:{id}. Events (client -> server): live:join {id}, live:leave {id}, live:chat {id,text},
// live:offer/live:answer/live:ice {id, to?, sdp|candidate} (WebRTC signalling relay; viewer -> host when `to` omitted).
// live:host-joined {id} tells waiting viewers that the host (re)connected so they can re-offer. Viewer-initiated negotiation: viewer sends live:offer, host answers with live:answer {to}.
// Server -> client: live:viewers {id,count}, live:message, live:viewer-joined {id,viewerId} (host only), live:ended,
// live:offer/answer/ice {id, from, ...}.
const hosts = new Map() // liveId -> host socket id
const REACTIONS = ['❤️', '🔥', '👏', '😂', '😍', '🎉', '💯', '🙏']
const UUID = /^[0-9a-f-]{36}$/i

export default ({ io, socket, user, rt }) => {
  const rooms = new Set()
  const room = (id) => `live:${id}`
  const viewerCount = (id) => Math.max(0, (io.sockets.adapter.rooms.get(room(id))?.size || 0) - (hosts.has(id) ? 1 : 0))

  async function publishCount(id, count) {
    rt.live(id, 'live:viewers', { id, count })
    await exec(`update live_sessions set viewers_now = $2, peak_viewers = greatest(peak_viewers, $2) where id = $1 and status = 'live'`, [id, count]).catch(() => {})
  }

  socket.on('live:join', async (p, ack) => {
    try {
      const id = p?.id
      if (!UUID.test(id || '')) return ack?.({ error: 'bad_id' })
      const s = await one(`select s.id, s.status, pr.user_id as host_user from live_sessions s join providers pr on pr.id = s.provider_id where s.id = $1`, [id])
      if (!s || s.status !== 'live') return ack?.({ error: 'not_live' })
      const isHost = !!user && user.id === s.hostUser
      socket.join(room(id)); rooms.add(id)
      const hostAlive = (hid) => { const h = hosts.get(hid); return !!h && !!io.sockets.adapter.rooms.get(room(hid))?.has(h) }
      if (hosts.has(id) && !hostAlive(id)) hosts.delete(id)   // stale entry (e.g. session ended via REST)
      if (isHost) { hosts.set(id, socket.id); socket.to(room(id)).emit('live:host-joined', { id }) }
      else if (hosts.has(id)) io.to(hosts.get(id)).emit('live:viewer-joined', { id, viewerId: socket.id })
      const count = viewerCount(id)
      await publishCount(id, count)
      ack?.({ ok: true, host: isHost, viewers: count, hostSocketId: hosts.get(id) || null })
    } catch (e) { ack?.({ error: 'server' }) }
  })

  async function leave(id) {
    if (!rooms.has(id)) return
    rooms.delete(id)
    socket.leave(room(id))
    if (hosts.get(id) === socket.id) { hosts.delete(id); rt.live(id, 'live:host-left', { id }) }
    await publishCount(id, viewerCount(id))
  }
  socket.on('live:leave', (p) => { if (p?.id) leave(p.id) })
  socket.on('disconnecting', () => { for (const id of [...rooms]) leave(id) })

  socket.on('live:chat', async (p, ack) => {
    try {
      if (!user) return ack?.({ error: 'auth' })
      const text = String(p?.text || '').trim().slice(0, 300)
      if (!text || !rooms.has(p?.id)) return ack?.({ error: 'bad_request' })
      const m = await one('insert into live_messages(live_id, user_id, name, text) values ($1,$2,$3,$4) returning id, user_id, name, text, at', [p.id, user.id, user.name, text])
      rt.live(p.id, 'live:message', m)
      ack?.({ ok: true })
    } catch { ack?.({ error: 'server' }) }
  })

  // floating reactions and taps: not stored, lightly rate limited per socket
  let reacts = 0, reactAt = 0
  socket.on('live:react', (p) => {
    if (!rooms.has(p?.id) || !REACTIONS.includes(p?.emoji)) return
    if (Date.now() - reactAt > 1000) { reactAt = Date.now(); reacts = 0 }
    if (++reacts > 8) return
    rt.live(p.id, 'live:reaction', { id: p.id, emoji: p.emoji, name: user?.name || null })
  })

  for (const ev of ['live:offer', 'live:answer', 'live:ice']) {
    socket.on(ev, (p) => {
      const id = p?.id
      if (!rooms.has(id)) return
      const isHost = hosts.get(id) === socket.id
      // Host must name the viewer; viewers always go to the host. Target must be in the same room.
      const to = isHost ? p.to : hosts.get(id)
      if (!to || !io.sockets.adapter.rooms.get(room(id))?.has(to)) return
      io.to(to).emit(ev, { id, from: socket.id, sdp: p.sdp, candidate: p.candidate })
    })
  }
}
