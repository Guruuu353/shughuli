import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { createHash, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { config } from '../config.js'
import { q, one, exec, tx } from '../db.js'
import { wrap, parse, badRequest, conflict, forbidden, AppError } from '../lib/errors.js'
import { hashPassword, verifyPassword, signToken } from '../lib/auth.js'
import { normalizePhone } from '../lib/phone.js'
import { otpCode } from '../lib/ids.js'
import { sendSms } from '../lib/sms.js'
import { audit } from '../lib/audit.js'
import { publicUser } from '../middleware/auth.js'
import { getSettings } from '../settings.js'
import { marketingSchema, marketingFields } from '../lib/consent.js'

export const mount = '/auth'
const r = Router()

const tooMany = (msg) => ({ error: { code: 'rate_limited', message: msg } })
const limiter = (windowMs, limit, msg) => rateLimit({
  windowMs, limit: Number(process.env.AUTH_RATE_MULT || 1) * limit, standardHeaders: true, legacyHeaders: false,
  handler: (_req, res) => res.status(429).json(tooMany(msg)),
})
const loginLimit = limiter(15 * 60_000, 20, 'Too many sign-in attempts. Try again in a few minutes.')
const registerLimit = limiter(60 * 60_000, 10, 'Too many sign-ups from this network. Try again later.')
const otpLimit = limiter(10 * 60_000, 10, 'Too many code requests. Try again later.')

const phoneSchema = z.string().trim().transform((v, ctx) => {
  const p = normalizePhone(v)
  if (!p) ctx.addIssue({ code: 'custom', message: 'Enter a valid Kenyan phone number, e.g. 0712 345 678' })
  return p
})
const passwordSchema = z.string().min(8, 'At least 8 characters').max(72, 'At most 72 characters').refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), 'Include at least one letter and one number')
const codeSchema = z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code')

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name').max(80),
  phone: phoneSchema,
  password: passwordSchema,
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(120).optional().or(z.literal('').transform(() => undefined)),
  referral: z.string().trim().max(40).optional(),
  marketingOptIn: z.boolean().optional(),
  marketing: marketingSchema.optional(),   // {optIn, channels:{push,sms,whatsapp,email}} (preferred over marketingOptIn)
  consents: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
})

// Customers must accept these; provider/rider agreements are accepted when applying (routes/provider.js).
const REQUIRED_CONSENTS = ['terms-of-service', 'privacy-policy']
const issue = (user) => ({ token: signToken(user), user: publicUser(user) })
const DUMMY_HASH = hashPassword('not-a-real-password') // promise; keeps login timing similar for unknown phones

r.post('/register', registerLimit, wrap(async (req, res) => {
  const b = parse(registerSchema, req.body)
  const s = await getSettings()
  if (s.flags.registrationOpen === false) throw forbidden('Registration is closed for now')

  // Required legal documents (terms, privacy, ...) must all be accepted.
  const pages = await q('select slug, version, requires_consent from pages where published')
  const bySlug = new Map(pages.map((p) => [p.slug, p]))
  const unknown = b.consents.filter((c) => !bySlug.has(c))
  if (unknown.length) throw badRequest('Unknown consent document', { consents: `Unknown: ${unknown.join(', ')}` })
  const missing = pages.filter((p) => REQUIRED_CONSENTS.includes(p.slug) && !b.consents.includes(p.slug)).map((p) => p.slug)
  if (missing.length) throw badRequest('Please accept the required terms to continue', { consents: `Required: ${missing.join(', ')}` })

  if (await one('select 1 as x from users where phone = $1', [b.phone])) throw conflict('That phone number is already registered', { phone: 'Already registered. Try signing in.' })
  if (b.email && await one('select 1 as x from users where email = $1', [b.email])) throw conflict('That email is already registered', { email: 'Already registered' })

  const mk = marketingFields(b.marketing ?? { optIn: !!b.marketingOptIn })
  const hash = await hashPassword(b.password)
  const termsVersion = bySlug.get('terms-of-service')?.version ?? null
  const user = await tx(async ({ one: o, exec: e }) => {
    const u = await o(
      `insert into users(name, phone, email, password_hash, terms_version, marketing_opt_in, last_login_at)
       values ($1,$2,$3,$4,$5,$6, now()) returning *`,
      [b.name, b.phone, b.email || null, hash, termsVersion, mk.optIn])
    if (mk.optIn || b.marketing) {
      const u2 = await o(`update users set marketing_channels = $2::jsonb, marketing_consent_at = now(), marketing_consent_source = 'register' where id = $1 returning *`, [u.id, JSON.stringify(mk.channels)])
      Object.assign(u, u2)
      await e('insert into consents(user_id, doc_slug, version, ip, source, meta) values ($1,$2,$3,$4,$5,$6::jsonb)', [u.id, mk.optIn ? 'marketing-optin' : 'marketing-optout', 1, req.ip || null, 'register', JSON.stringify({ channels: mk.channels })])
    }
    for (const slug of new Set(b.consents)) {
      await e('insert into consents(user_id, doc_slug, version, ip) values ($1,$2,$3,$4)', [u.id, slug, bySlug.get(slug).version, req.ip || null])
    }
    return u
  })
  await audit(req, 'auth.register', 'user', user.id, { referral: b.referral || null, consents: b.consents }, { actor: user })
  res.status(201).json(issue(user))
}))

r.post('/login', loginLimit, wrap(async (req, res) => {
  const b = parse(z.object({ phone: phoneSchema, password: z.string().min(1, 'Enter your password').max(200) }), req.body)
  const u = await one('select * from users where phone = $1', [b.phone])
  const ok = await verifyPassword(b.password, u?.passwordHash || await DUMMY_HASH)
  if (!u || !ok) throw new AppError(401, 'invalid_credentials', 'Wrong phone number or password')
  if (u.status !== 'active') throw forbidden('This account is not active. Contact support.')
  await exec('update users set last_login_at = now() where id = $1', [u.id])
  await audit(req, 'auth.login', 'user', u.id, {}, { actor: u })
  res.json(issue(u))
}))

// ---- OTP ----
const hashOtp = (phone, purpose, code) => createHash('sha256').update(`${phone}:${purpose}:${code}:${config.jwtSecret}`).digest('hex')
const sameHash = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))
const MAX_ATTEMPTS = 5

async function checkOtp(phone, purpose, code) {
  const row = await one(
    `select * from otp_codes where identifier = $1 and purpose = $2 and used_at is null and expires_at > now()
     order by created_at desc limit 1`, [phone, purpose])
  const bad = () => new AppError(400, 'invalid_code', 'That code is wrong or has expired')
  if (!row || row.attempts >= MAX_ATTEMPTS) throw bad()
  if (!sameHash(row.codeHash, hashOtp(phone, purpose, code))) {
    await exec('update otp_codes set attempts = attempts + 1 where id = $1', [row.id])
    throw bad()
  }
  // claim atomically so a code can be used once even with concurrent requests
  const claimed = await one('update otp_codes set used_at = now() where id = $1 and used_at is null returning id', [row.id])
  if (!claimed) throw bad()
}

r.post('/otp/request', otpLimit, wrap(async (req, res) => {
  const b = parse(z.object({ phone: phoneSchema, purpose: z.enum(['login', 'reset']).default('login') }), req.body)
  const recent = await one(
    `select count(*)::int as n, max(created_at) as last from otp_codes where identifier = $1 and created_at > now() - interval '1 hour'`, [b.phone])
  if (recent.last && Date.now() - new Date(recent.last).getTime() < 30_000) throw new AppError(429, 'rate_limited', 'Please wait 30 seconds before asking for another code')
  if (recent.n >= 5) throw new AppError(429, 'rate_limited', 'Too many codes requested. Try again in an hour.')
  const u = await one('select id, status from users where phone = $1', [b.phone])
  // Same response whether or not the number is registered (no account enumeration). Codes are only created/sent for real active users.
  let devCode
  if (u && u.status === 'active') {
    const code = otpCode()
    await exec(`insert into otp_codes(identifier, purpose, code_hash, expires_at) values ($1,$2,$3, now() + interval '10 minutes')`,
      [b.phone, b.purpose, hashOtp(b.phone, b.purpose, code)])
    await sendSms(b.phone, `Your Shughuli code is ${code}. It expires in 10 minutes. Never share it.`)
    if (config.devOtpEcho) devCode = code
  } else {
    // still record the request so rate limits apply to unknown numbers too
    await exec(`insert into otp_codes(identifier, purpose, code_hash, expires_at, used_at) values ($1,$2,'-', now(), now())`, [b.phone, b.purpose])
  }
  res.json({ ok: true, ...(devCode ? { devCode } : {}) })
}))

r.post('/otp/verify', otpLimit, wrap(async (req, res) => {
  const b = parse(z.object({ phone: phoneSchema, code: codeSchema }), req.body)
  const u = await one('select * from users where phone = $1', [b.phone])
  if (!u || u.status !== 'active') throw new AppError(400, 'invalid_code', 'That code is wrong or has expired')
  await checkOtp(b.phone, 'login', b.code)
  const user = await one('update users set phone_verified = true, last_login_at = now() where id = $1 returning *', [u.id])
  await audit(req, 'auth.login_otp', 'user', u.id, {}, { actor: user })
  res.json(issue(user))
}))

r.post('/password/reset', otpLimit, wrap(async (req, res) => {
  const b = parse(z.object({ phone: phoneSchema, code: codeSchema, password: passwordSchema }), req.body)
  const u = await one('select * from users where phone = $1', [b.phone])
  if (!u || u.status !== 'active') throw new AppError(400, 'invalid_code', 'That code is wrong or has expired')
  await checkOtp(b.phone, 'reset', b.code)
  await exec('update users set password_hash = $1, phone_verified = true, updated_at = now() where id = $2', [await hashPassword(b.password), u.id])
  await exec('delete from passkeys where user_id = $1', [u.id])
  await audit(req, 'auth.password_reset', 'user', u.id, {}, { actor: u })
  res.json({ ok: true })
}))

export default r
