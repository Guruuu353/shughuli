// Fingerprint / face sign-in (WebAuthn passkeys). The fingerprint never leaves the phone: we only store a public key.
import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from '@simplewebauthn/server'
import { config } from '../config.js'
import { q, one, exec } from '../db.js'
import { wrap, parse, forbidden, notFound, badRequest, AppError } from '../lib/errors.js'
import { requireAuth, publicUser } from '../middleware/auth.js'
import { signToken } from '../lib/auth.js'
import { audit } from '../lib/audit.js'

export const mount = '/auth/passkeys'
const r = Router()
const limit = rateLimit({ windowMs: 15 * 60_000, limit: Number(process.env.AUTH_RATE_MULT || 1) * 40, standardHeaders: true, legacyHeaders: false })

// The site asking must be one of ours; the passkey is bound to that hostname.
function site(req) {
  const origin = req.get('origin') || config.appUrl
  let u
  try { u = new URL(origin) } catch { throw forbidden('Unknown site') }
  const known = [config.appUrl, config.publicUrl, ...config.corsOrigins].some((o) => { try { return new URL(o).origin === u.origin } catch { return false } })
  const local = !config.isProd && ['localhost', '127.0.0.1'].includes(u.hostname)
  if (!known && !local) throw forbidden('Unknown site')
  return { origin: u.origin, rpID: u.hostname }
}
const saveChallenge = async (challenge, purpose, userId = null) =>
  (await one(`insert into passkey_challenges(challenge, user_id, purpose, expires_at) values ($1,$2,$3, now() + interval '5 minutes') returning id`, [challenge, userId, purpose])).id
async function takeChallenge(id, purpose) {
  const row = await one('delete from passkey_challenges where id = $1 and purpose = $2 and expires_at > now() returning *', [id, purpose])
  if (!row) throw badRequest('That attempt expired. Try again.')
  return row
}
const body = z.object({ challengeId: z.string().uuid(), response: z.record(z.any()), deviceName: z.string().trim().max(60).optional() })

r.get('/', requireAuth, wrap(async (req, res) => {
  res.json({ items: await q('select id, device_name, created_at, last_used_at from passkeys where user_id = $1 order by created_at', [req.user.id]) })
}))
r.delete('/:id', requireAuth, wrap(async (req, res) => {
  const row = await one('delete from passkeys where id = $1 and user_id = $2 returning id', [req.params.id, req.user.id])
  if (!row) throw notFound('Not found')
  await audit(req, 'auth.passkey_remove', 'user', req.user.id, {})
  res.json({ ok: true })
}))

r.post('/register/options', requireAuth, wrap(async (req, res) => {
  const { rpID } = site(req)
  const have = await q('select id, transports from passkeys where user_id = $1', [req.user.id])
  const options = await generateRegistrationOptions({
    rpName: 'Shughuli', rpID, userName: req.user.phone, userDisplayName: req.user.name, userID: new TextEncoder().encode(req.user.id),
    attestationType: 'none', excludeCredentials: have.map((c) => ({ id: c.id, transports: c.transports })),
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'required', authenticatorAttachment: 'platform' },
  })
  res.json({ options, challengeId: await saveChallenge(options.challenge, 'register', req.user.id) })
}))
r.post('/register/verify', requireAuth, wrap(async (req, res) => {
  const b = parse(body, req.body)
  const { origin, rpID } = site(req)
  const c = await takeChallenge(b.challengeId, 'register')
  if (c.userId !== req.user.id) throw forbidden()
  let v
  try { v = await verifyRegistrationResponse({ response: b.response, expectedChallenge: c.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true }) } catch (e) { throw badRequest('Could not verify that fingerprint: ' + e.message) }
  if (!v.verified) throw badRequest('Could not verify that fingerprint')
  const k = v.registrationInfo.credential
  await exec('insert into passkeys(id, user_id, public_key, counter, transports, device_name) values ($1,$2,$3,$4,$5,$6) on conflict (id) do nothing',
    [k.id, req.user.id, Buffer.from(k.publicKey).toString('base64url'), k.counter, k.transports || [], b.deviceName || 'This phone'])
  await audit(req, 'auth.passkey_add', 'user', req.user.id, {})
  res.status(201).json({ ok: true })
}))

r.post('/login/options', limit, wrap(async (req, res) => {
  const { rpID } = site(req)
  const options = await generateAuthenticationOptions({ rpID, userVerification: 'required' })
  res.json({ options, challengeId: await saveChallenge(options.challenge, 'login') })
}))
r.post('/login/verify', limit, wrap(async (req, res) => {
  const b = parse(body, req.body)
  const { origin, rpID } = site(req)
  const c = await takeChallenge(b.challengeId, 'login')
  const key = await one('select * from passkeys where id = $1', [String(b.response.id || '')])
  if (!key) throw new AppError(401, 'unknown_passkey', 'This fingerprint is not set up here. Sign in with your password once, then turn it on in your account.')
  let v
  try {
    v = await verifyAuthenticationResponse({ response: b.response, expectedChallenge: c.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
      credential: { id: key.id, publicKey: new Uint8Array(Buffer.from(key.publicKey, 'base64url')), counter: Number(key.counter), transports: key.transports } })
  } catch { throw new AppError(401, 'invalid_credentials', 'Fingerprint sign-in failed') }
  if (!v.verified) throw new AppError(401, 'invalid_credentials', 'Fingerprint sign-in failed')
  const u = await one('select * from users where id = $1', [key.userId])
  if (!u || u.status !== 'active') throw forbidden('This account is not active. Contact support.')
  await exec('update passkeys set counter = $2, last_used_at = now() where id = $1', [key.id, v.authenticationInfo.newCounter])
  await exec('update users set last_login_at = now() where id = $1', [u.id])
  await audit(req, 'auth.login_passkey', 'user', u.id, {}, { actor: u })
  res.json({ token: signToken(u), user: publicUser(u) })
}))

export default r
