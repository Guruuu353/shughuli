import { io } from 'socket.io-client'
import { API_URL, token } from './client'

// One shared socket. Reconnects with the current token; call resetSocket() after login/logout.
let socket = null
export function getSocket() {
  if (!socket) socket = io(API_URL || undefined, { path: '/socket.io', auth: (cb) => cb({ token: token.get() }), autoConnect: true, reconnectionDelayMax: 10000 })
  return socket
}
export function resetSocket() { if (socket) { socket.disconnect(); socket = null } }
