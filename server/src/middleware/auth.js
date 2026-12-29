import { verifyToken } from '../lib/auth.js'
import { one } from '../db.js'
import { unauthorized, forbidden } from '../lib/errors.js'

// Global: attaches req.user (full DB row, camelCased) when a valid Bearer token is present.
export async function attachUser(req, _res, next) {
  try {
    const h = req.headers.authorization || ''
    const t = h.startsWith('Bearer ') ? h.slice(7) : null
    const claims = t && verifyToken(t)
    req.user = claims ? await one('select * from users where id = $1', [claims.sub]) : null
    if (req.user && req.user.status !== 'active') req.user = null
    next()
  } catch (e) { next(e) }
}
export const requireAuth = (req, _res, next) => (req.user ? next() : next(unauthorized()))
export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user) return next(unauthorized())
  return req.user.roles.some((r) => roles.includes(r)) ? next() : next(forbidden())
}
export const requireAdmin = requireRole('admin')

// Strip secrets before sending a user to the client.
export const publicUser = (u) => u && ({
  id: u.id, name: u.name, phone: u.phone, email: u.email, roles: u.roles, status: u.status, avatarUrl: u.avatarUrl,
  lang: u.lang, areaId: u.areaId, locationConsent: u.locationConsent, alertRadiusM: u.alertRadiusM, walletBalance: u.walletBalance,
  phoneVerified: u.phoneVerified, marketingOptIn: u.marketingOptIn, marketingChannels: u.marketingChannels, marketingConsentAt: u.marketingConsentAt, termsVersion: u.termsVersion, createdAt: u.createdAt,
})
