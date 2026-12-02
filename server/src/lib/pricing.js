import { haversine } from './geo.js'

const roundTo = (n, step) => Math.round(n / step) * step

export const isNight = (s, d = new Date()) => {
  const h = d.getHours()
  return h >= s.pricing.nightStartHour || h < s.pricing.nightEndHour
}
export const roadKmS = (a, b, s) => Math.max(0.3, +(haversine(a, b) * s.pricing.roadFactor).toFixed(1))
export const modesForKm = (km, s) => Object.entries(s.modes).filter(([, m]) => km <= m.maxKm).map(([id, m]) => ({ id, ...m }))

/**
 * Server-authoritative quote. Same maths as the PWA preview.
 * kind 'errand'  : delivery by distance pickup -> dropoff
 * kind 'service' : provider travels to `to`; delivery = travel fee, servicePrice = package total
 * budget = item money the runner will spend (held; unused part refunded)
 */
export function quote({ kind, mode, from, to, provider, rush = false, budget = 0, servicePrice = null }, s) {
  const m = s.modes[mode]
  if (!m) throw new Error('Unknown mode ' + mode)
  const step = s.pricing.roundTo
  const km = roadKmS(from, to, s)
  let delivery
  if (kind === 'service') {
    const travelKm = roadKmS(provider, to, s)
    delivery = roundTo(Math.max(50, 30 * travelKm), step)
  } else {
    delivery = roundTo(m.base + m.perKm * Math.max(0, km - m.freeKm), step)
  }
  if (rush) delivery = roundTo(delivery * s.pricing.rushMultiplier, step)
  const night = isNight(s) ? s.pricing.nightSurcharge : 0
  const fee = Math.ceil((delivery * s.pricing.serviceFeePct) / 100 / 5) * 5
  const sp = Math.max(0, servicePrice || 0)
  const b = Math.max(0, budget)
  const total = delivery + night + fee + sp + b
  const etaMin = Math.max(8, Math.round((km / m.speed) * 60) + 10)
  return { km, delivery, night, fee, servicePrice: sp, budget: b, total, etaMin }
}
