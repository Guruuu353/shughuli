// Kenyan numbers: 07xx / 01xx / +254… / 254… -> 2547XXXXXXXX (or 2541XXXXXXXX)
export function normalizePhone(input) {
  const d = String(input || '').replace(/[^\d]/g, '')
  let n = d
  if (d.startsWith('0')) n = '254' + d.slice(1)
  else if (d.startsWith('7') || d.startsWith('1')) n = '254' + d
  return /^254[17]\d{8}$/.test(n) ? n : null
}
export const maskPhone = (p) => (p ? p.slice(0, 5) + '****' + p.slice(-3) : '')
