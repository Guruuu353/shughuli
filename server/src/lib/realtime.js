// Singleton used by routes to push realtime events. No-ops until initRealtime() has run (e.g. in scripts/tests).
let io = null
export const setIo = (i) => { io = i }
export const getIo = () => io
export const rt = {
  user: (userId, event, data) => io && io.to(`user:${userId}`).emit(event, data),
  order: (orderId, event, data) => io && io.to(`order:${orderId}`).emit(event, data),
  riders: (event, data) => io && io.to('riders').emit(event, data),
  admin: (event, data) => io && io.to('admin').emit(event, data),
  live: (liveId, event, data) => io && io.to(`live:${liveId}`).emit(event, data),
  room: (room, event, data) => io && io.to(room).emit(event, data),
}
