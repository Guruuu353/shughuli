import { haversine } from './geo.js'
import { peekRoadKm } from './routing.js'

const roundTo = (n, step) => Math.round(n / step) * step
const CLASS_RANK = { light: 0, medium: 1, heavy: 2 }

// hours are Nakuru time (UTC+3) whatever timezone the server runs in
const localHour = (d) => (d.getUTCHours() + 3) % 24
export const isNight = (s, d = new Date()) => {
  const h = localHour(d)
  return h >= s.pricing.nightStartHour || h < s.pricing.nightEndHour
}
export const isRushHour = (s, d = new Date()) => {
  const h = localHour(d)
  return (s.pricing.rushHours || []).some(([a, b]) => h >= a && h < b)
}
// road km: the real routed distance when a recent /quote or /route call cached it, else haversine * roadFactor
export const roadKmS = (a, b, s) => {
  const known = peekRoadKm(a, b)
  if (known != null) return Math.max(0.3, known)
  return Math.max(0.3, +(haversine(a, b) * s.pricing.roadFactor).toFixed(1))
}
export const modesForKm = (km, s) => Object.entries(s.modes).filter(([, m]) => km <= m.maxKm).map(([id, m]) => ({ id, ...m }))

/** weight class of an order from its category and item count */
export function weightClassOf(items, s) {
  const p = s.pricing
  const count = items?.count || 0
  let c = 'light'
  if ((p.heavyCategories || []).includes(items?.catId)) c = 'medium'
  if (count >= (p.mediumItems || 8)) c = 'medium'
  if (count >= (p.heavyItems || 20) || (p.veryHeavyCategories || []).includes(items?.catId)) c = 'heavy'
  return c
}
export const modeFitsClass = (mode, cls, s) => CLASS_RANK[s.pricing.modeMaxClass?.[mode] || 'heavy'] >= CLASS_RANK[cls]

export function expectedMinutes(km, mode, s, { service = false, shop = true } = {}) {
  const kmh = Number(s.speeds?.kmh?.[mode]) || Number(s.modes[mode]?.speed) || 20
  const travel = Math.round((km / kmh) * 60)
  if (service) return Math.max(5, travel + (s.speeds?.dispatchMin ?? 5))
  const dwell = (shop ? s.speeds?.dwellShopMin ?? 6 : 0) + (s.speeds?.dwellHandoverMin ?? 3)
  return Math.max(8, travel + dwell + (s.speeds?.dispatchMin ?? 5))
}

/**
 * Server-authoritative quote. Same maths as the PWA preview.
 * kind 'errand'  : delivery by distance pickup -> dropoff
 * kind 'service' : provider travels to `to`; delivery = travel fee, servicePrice = package total
 * budget = item money the runner will spend (held; unused part refunded)
 * optional: km (override road km), items {count, catId} -> handling / weight-class fees, now (Date)
 * Backward compatible: all new output fields are additions (breakdown, handling, rushHour, weightClass, expectedMinutes, phases).
 */
export function quote({ kind, mode, from, to, provider, rush = false, budget = 0, servicePrice = null, km: kmOverride = null, items = null, now = new Date(), stops = 0 }, s) {
  const m = s.modes[mode]
  if (!m) throw new Error('Unknown mode ' + mode)
  const P = s.pricing
  const step = P.roundTo
  const km = kmOverride != null ? Math.max(0.3, kmOverride) : roadKmS(from, to, s)
  const weightClass = items ? weightClassOf(items, s) : 'light'
  let base = 0, distance = 0, handling = 0, rushHour = 0, vehicleKm = km, nearby = 0, extraStops = 0
  if (kind === 'service') {
    const travelKm = provider ? roadKmS(provider, to, s) : km
    vehicleKm = travelKm
    distance = Math.max(50, 30 * travelKm)
  } else {
    base = m.base
    if (km <= (P.nearbyKm || 0) && !stops) nearby = Math.round((m.base * (P.nearbyDiscountPct || 0)) / 100)
    if (stops > 2) extraStops = (stops - 2) * (P.stopFee || 0)
    distance = m.perKm * Math.max(0, km - m.freeKm)
    if (items) {
      const n = items.count || 0
      handling += Math.min(P.maxHandling ?? 300, Math.max(0, n - (P.perItemAfter ?? 5)) * (P.perItem ?? 8))
      handling += P.weightClassFee?.[weightClass] || 0
      if ((P.heavyCategories || []).includes(items.catId)) handling += P.heavyHandling || 0
    }
    if (isRushHour(s, now)) rushHour = P.rushHourSurcharge || 0
  }
  let delivery = roundTo(base - nearby + distance + handling + rushHour + extraStops, step)
  if (kind === 'service') delivery = roundTo(Math.max(50, distance), step)
  let rushExtra = 0
  if (rush) { const d2 = roundTo(delivery * P.rushMultiplier, step); rushExtra = d2 - delivery; delivery = d2 }
  const night = isNight(s, now) ? P.nightSurcharge : 0
  const fee = Math.ceil((delivery * P.serviceFeePct) / 100 / 5) * 5
  const sp = Math.max(0, servicePrice || 0)
  const b = Math.max(0, budget)
  const total = delivery + night + fee + sp + b
  const expMin = expectedMinutes(vehicleKm, mode, s, { service: kind === 'service' })
  const kmh = Number(s.speeds?.kmh?.[mode]) || Number(m.speed) || 20
  return {
    km, delivery, night, fee, servicePrice: sp, budget: b, total, etaMin: expMin,
    expectedMinutes: expMin, weightClass, handling: Math.round(handling), rushHour,
    phases: { dispatchMin: s.speeds?.dispatchMin ?? 5, dwellShopMin: kind === 'service' ? 0 : s.speeds?.dwellShopMin ?? 6, travelMin: Math.round((vehicleKm / kmh) * 60), dwellHandoverMin: kind === 'service' ? 0 : s.speeds?.dwellHandoverMin ?? 3 },
    breakdown: { base: Math.round(base), nearby, extraStops, distance: Math.round(distance), handling: Math.round(handling), rushHour, rush: rushExtra, night, serviceFee: fee },
  }
}

/** Per-vehicle table + recommendation for the wizard. rows: [{mode,label,emoji,ok,price,etaMinutes,reason}] */
export function vehicleTable({ kind, from, to, provider, rush, budget, servicePrice, km, items, catDefaultMode, now, stops }, s) {
  if (kind === 'service') return { vehicles: [], recommendedMode: null, recommendedReason: null, weightClass: 'light' }
  const cls = weightClassOf(items, s)
  const rows = Object.entries(s.modes).map(([id, m]) => {
    let ok = true, reason = ''
    if (km > m.maxKm) { ok = false; reason = `Only covers up to ${m.maxKm} km` } else if (!modeFitsClass(id, cls, s)) { ok = false; reason = cls === 'heavy' ? 'Too heavy for this vehicle' : 'Load too big for this vehicle' }
    const qt = quote({ kind, mode: id, from, to, provider, rush, budget, servicePrice, km, items, now, stops }, s)
    return { mode: id, label: m.label, emoji: m.emoji, note: m.note, ok, price: qt.delivery + qt.night + qt.fee, etaMinutes: qt.expectedMinutes, reason: ok ? '' : reason, maxKm: m.maxKm }
  }).sort((a, b) => s.modes[a.mode].maxKm - s.modes[b.mode].maxKm)
  const oks = rows.filter((r) => r.ok)
  let rec = null, why = null
  if (oks.length) {
    const cheapest = (arr) => arr.slice().sort((a, b) => a.price - b.price)[0]
    if (cls === 'heavy') { rec = cheapest(oks); why = `Heavy items → ${rec.label.toLowerCase()}` } else if (cls === 'medium') {
      const pref = oks.filter((r) => ['boda', 'tuktuk'].includes(r.mode))
      rec = pref.find((r) => r.mode === 'tuktuk' && items?.count >= (s.pricing.mediumItems || 8)) || pref.find((r) => r.mode === 'boda') || cheapest(oks)
      why = `Bigger load → ${rec.label.toLowerCase()}`
    } else {
      const short = km <= (s.pricing.shortTripKm || 2.5)
      rec = oks.find((r) => r.mode === catDefaultMode && ['foot', 'bicycle', 'boda'].includes(r.mode)) || oks.find((r) => r.mode === 'boda') || cheapest(oks)
      why = rec.mode === 'foot' ? 'Walking errand → on foot' : `${short ? 'Short trip' : 'Light load'} → ${rec.label.toLowerCase()}`
    }
  }
  return { vehicles: rows, recommendedMode: rec?.mode || null, recommendedReason: why, weightClass: cls }
}
