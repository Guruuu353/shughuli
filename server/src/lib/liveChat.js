import { one } from '../db.js'
import { rt } from './realtime.js'
import { chatMediaOk } from './files.js'

// One path for chat over the socket and over HTTP. Returns null when there is nothing valid to send.
export async function addLiveMessage(liveId, user, { text, mediaUrl }) {
  const t = String(text || '').trim().slice(0, 300)
  const media = typeof mediaUrl === 'string' && chatMediaOk(mediaUrl) ? mediaUrl : null
  if (!t && !media) return null
  const m = await one('insert into live_messages(live_id, user_id, name, text, media_url) values ($1,$2,$3,$4,$5) returning id, user_id, name, text, media_url, at', [liveId, user.id, user.name, t, media])
  rt.live(liveId, 'live:message', m)
  return m
}
