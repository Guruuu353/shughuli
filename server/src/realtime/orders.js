import { one } from '../db.js'
import { loadOrder, getMyProvider, pingFromUser } from '../lib/orderFlow.js'

// Client -> server: order:join {id} (ack {ok}|{error}), order:leave {id}, rider:join (re-join the riders room after approval),
// rider:ping {lat,lng,heading,speed,accuracy} (same rules as POST /rider/ping).
// Server -> client (emitted from lib/orderFlow): order:update, job:new (to user:{riderUserId}), job:taken (room riders), rider:pos {orderId,lat,lng,heading}.
// Customers/providers/riders/admins already receive order:update through their user room; order:join serves extra tabs/devices.
export default ({ socket, user }) => {
  if (!user) return
  const joinRiders = async () => {
    const p = await getMyProvider(user.id, ['rider', 'mover'])
    if (p && p.status === 'approved') { socket.join('riders'); return true }
    return false
  }
  joinRiders().catch(() => {})
  socket.on('rider:join', async (_p, ack) => { try { ack?.({ ok: await joinRiders() }) } catch { ack?.({ error: 'server' }) } })

  socket.on('order:join', async (p, ack) => {
    try {
      const id = String(p?.id || '').toUpperCase()
      const o = id && (await loadOrder(id))
      if (!o) return ack?.({ error: 'not_found' })
      const fresh = await one('select roles from users where id = $1', [user.id])
      const ok = fresh?.roles?.includes('admin') || o.customerId === user.id || o.providerUserId === user.id || o.riderUserId === user.id
      if (!ok) return ack?.({ error: 'forbidden' })
      socket.join(`order:${id}`)
      ack?.({ ok: true, status: o.status })
    } catch { ack?.({ error: 'server' }) }
  })
  socket.on('order:leave', (p) => { if (p?.id) socket.leave(`order:${String(p.id).toUpperCase()}`) })

  socket.on('rider:ping', async (p, ack) => {
    try { ack?.(await pingFromUser(user.id, p)) } catch (e) { ack?.({ error: e.code || 'server', message: e.message }) }
  })
}
