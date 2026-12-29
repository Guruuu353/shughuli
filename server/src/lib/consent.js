import { z } from 'zod'
import { tx } from '../db.js'

export const marketingSchema = z.object({
  optIn: z.boolean(),
  // also accept a list of channel names (older app builds send that)
  channels: z.preprocess((v) => (Array.isArray(v) ? Object.fromEntries(v.map((c) => [c, true])) : v), z.object({ push: z.boolean(), sms: z.boolean(), whatsapp: z.boolean(), email: z.boolean() }).partial()).optional(),
})

const CH = ['push', 'sms', 'whatsapp', 'email']
// Normalise {optIn, channels?} -> { optIn, channels:{push,sms,whatsapp,email} }. Opted in with no channels listed = all channels; opted out = none.
export function marketingFields(m) {
  const optIn = !!m?.optIn
  const channels = Object.fromEntries(CH.map((c) => [c, optIn && (m?.channels ? m.channels[c] === true : true)]))
  return { optIn: optIn && CH.some((c) => channels[c]), channels }
}

// Records the choice on the user row and an immutable row in `consents` (timestamp, source, ip, channels).
export async function setMarketingConsent(req, userId, m, source) {
  const mk = marketingFields(m)
  return tx(async ({ one, exec }) => {
    const u = await one(`update users set marketing_opt_in = $2, marketing_channels = $3::jsonb, marketing_consent_at = now(), marketing_consent_source = $4, updated_at = now() where id = $1 returning *`,
      [userId, mk.optIn, JSON.stringify(mk.channels), source])
    await exec('insert into consents(user_id, doc_slug, version, ip, source, meta) values ($1,$2,$3,$4,$5,$6::jsonb)',
      [userId, mk.optIn ? 'marketing-optin' : 'marketing-optout', 1, req?.ip || null, source, JSON.stringify({ channels: mk.channels })])
    return u
  })
}
