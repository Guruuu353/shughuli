import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { config } from '../config.js'

// AES-256-GCM for secrets stored in the settings table. Key is derived from JWT_SECRET.
const key = () => createHash('sha256').update('shughuli-settings-v1:' + config.jwtSecret).digest()
export const isEnc = (v) => typeof v === 'string' && v.startsWith('enc:v1:')
export function encrypt(plain) {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key(), iv)
  const ct = Buffer.concat([c.update(String(plain), 'utf8'), c.final()])
  return 'enc:v1:' + [iv, c.getAuthTag(), ct].map((b) => b.toString('base64url')).join(':')
}
export function decrypt(v) {
  if (!v) return ''
  if (!isEnc(v)) return String(v)
  try {
    const [iv, tag, ct] = v.slice(7).split(':').map((x) => Buffer.from(x, 'base64url'))
    const d = createDecipheriv('aes-256-gcm', key(), iv)
    d.setAuthTag(tag)
    return Buffer.concat([d.update(ct), d.final()]).toString('utf8')
  } catch { return '' }
}
export const mask = (v) => { const p = decrypt(v); return p ? '••••' + p.slice(-4) : '' }
export const isMasked = (v) => typeof v === 'string' && v.startsWith('••••')
