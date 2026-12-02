import { Server } from 'socket.io'
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { config } from '../config.js'
import { verifyToken } from '../lib/auth.js'
import { one } from '../db.js'
import { setIo, rt } from '../lib/realtime.js'

// Socket auth: client connects with io(url, { auth: { token } }). Anonymous sockets are allowed (public live viewing)
// but socket.data.user is null. Feature modules live in realtime/*.js and export default ({ io, socket, user, rt }) => void.
export async function initRealtime(httpServer) {
  const io = new Server(httpServer, { cors: { origin: config.corsOrigins, credentials: true }, maxHttpBufferSize: 1e6 })
  setIo(io)

  io.use(async (socket, next) => {
    try {
      const claims = socket.handshake.auth?.token && verifyToken(socket.handshake.auth.token)
      const user = claims ? await one('select * from users where id = $1', [claims.sub]) : null
      socket.data.user = user && user.status === 'active' ? user : null
      next()
    } catch (e) { next(e) }
  })

  const dir = fileURLToPath(new URL('./', import.meta.url))
  const mods = []
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'index.js').sort()) {
    mods.push((await import('./' + f)).default)
  }

  io.on('connection', (socket) => {
    const user = socket.data.user
    if (user) {
      socket.join(`user:${user.id}`)
      if (user.roles.includes('admin')) socket.join('admin')
    }
    for (const register of mods) register({ io, socket, user, rt })
  })
  return io
}
