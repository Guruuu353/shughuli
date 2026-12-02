const toRad = (d) => (d * Math.PI) / 180
export function haversine(a, b) {
  const R = 6371
  const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng)
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(s))
}
export const money = (n) => 'KES ' + Math.round(Number(n) || 0).toLocaleString('en-KE')
export const roadKm = (a, b, factor = 1.3) => Math.max(0.3, +(haversine(a, b) * factor).toFixed(1))
// Which modes (from /config modes) can cover this many km
export const modesFor = (modes, km) => Object.entries(modes || {}).filter(([, m]) => km <= m.maxKm).map(([id, m]) => ({ id, ...m }))
export const fmtDate = (d) => new Date(d).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
export const ago = (d) => {
  const s = Math.max(1, (Date.now() - new Date(d).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return Math.round(s / 60) + 'm ago'
  if (s < 86400) return Math.round(s / 3600) + 'h ago'
  return Math.round(s / 86400) + 'd ago'
}
export const normPhone = (p) => String(p || '').replace(/[\s-]/g, '')
export const validPhone = (p) => /^(\+?254|0)?[17]\d{8}$/.test(normPhone(p))
export const waLink = (phone, text) => `https://wa.me/${String(phone || '').replace(/\D/g, '')}${text ? '?text=' + encodeURIComponent(text) : ''}`
