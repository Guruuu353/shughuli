import { one } from '../db.js'
import { sendPush } from './push.js'
import { rt } from './realtime.js'

// Create an in-app notification and push it over the socket. Never throws (notifications are best-effort).
export async function notify(userId, { type, title, body = null, data = {} }) {
  try {
    const n = await one(
      'insert into notifications(user_id, type, title, body, data) values ($1,$2,$3,$4,$5::jsonb) returning *',
      [userId, type, title, body, JSON.stringify(data)]
    )
    rt.user(userId, 'notification', n)
    sendPush(userId, { id: n.id, title, body, type, data }).catch((e) => console.error('[push]', e.message)) // never delays the caller
    return n
  } catch (e) {
    console.error('[notify]', e.message)
    return null
  }
}
