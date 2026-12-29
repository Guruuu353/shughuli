import { q, exec } from './db.js'

export const DEFAULT_SETTINGS = {
  app: {
    name: 'Shughuli', tagline: 'Every errand in Nakuru, sorted.', city: 'Nakuru',
    supportPhone: '', whatsapp: '', email: '',
    company: { name: '', legalName: '', address: '', kraPin: '', dataProtectionRegNo: '' },
    supportHours: 'Mon-Sat 8:00-18:00', smsSenderId: '', defaultLanguage: 'en', currency: 'KES', termsVersion: '1', privacyVersion: '1',
    social: { website: '', facebook: '', instagram: '', tiktok: '', x: '', youtube: '' },
    maintenance: { enabled: false, message: 'Shughuli is being updated. Some things may be slow for a few minutes.' },
    referralReward: 0,
  },
  live: { stunUrls: ['stun:stun.l.google.com:19302'], turnUrls: [], turnUsername: '', turnCredential: '' },   // WebRTC ICE; mobile networks usually need TURN
  marketing: { adPrices: { home_hero: 300, home_mid: 200, explore: 150, feed: 100, featured: 120 }, minDays: 1, maxDays: 30 },   // KES per day
  modes: {
    foot: { label: 'On foot', emoji: '🚶', base: 80, perKm: 30, freeKm: 1, maxKm: 3, speed: 5, note: 'Short errands within the CBD' },
    bicycle: { label: 'Bicycle', emoji: '🚲', base: 100, perKm: 25, freeKm: 1, maxKm: 7, speed: 12, note: 'Cheap and quick in town' },
    boda: { label: 'Boda boda', emoji: '🏍️', base: 150, perKm: 35, freeKm: 1, maxKm: 30, speed: 25, note: 'Fastest for parcels and shopping' },
    tuktuk: { label: 'Tuk-tuk', emoji: '🛺', base: 250, perKm: 50, freeKm: 1, maxKm: 25, speed: 22, note: 'Medium loads, 2–3 bags' },
    mkokoteni: { label: 'Mkokoteni', emoji: '🛒', base: 300, perKm: 60, freeKm: 1, maxKm: 4, speed: 4, note: 'Cement, sacks, furniture within town' },
    pickup: { label: 'Pickup truck', emoji: '🛻', base: 900, perKm: 90, freeKm: 2, maxKm: 80, speed: 30, note: 'Building materials, farm produce' },
    canter: { label: 'Canter lorry', emoji: '🚚', base: 2500, perKm: 150, freeKm: 2, maxKm: 150, speed: 28, note: 'Moving house, bulk deliveries' },
  },
  pricing: {
    serviceFeePct: 6, roadFactor: 1.3, roundTo: 10, rushMultiplier: 1.4, nightSurcharge: 50, nightStartHour: 20, nightEndHour: 6,
    // delivery fee extensions (all optional tuning, KES)
    perItemAfter: 5, perItem: 8, maxHandling: 300,           // handling: each item beyond `perItemAfter` costs `perItem`, capped
    heavyHandling: 100, heavyCategories: ['building', 'farminputs', 'produce', 'moving', 'hardware', 'gaswater'], veryHeavyCategories: ['building', 'farminputs', 'moving'],
    modeMaxClass: { foot: 'light', bicycle: 'light', boda: 'medium', tuktuk: 'medium', mkokoteni: 'heavy', pickup: 'heavy', canter: 'heavy' },
    weightClassFee: { light: 0, medium: 40, heavy: 120 },     // chosen by item count / category
    mediumItems: 8, heavyItems: 20,                           // item-count thresholds for medium / heavy class
    rushHourSurcharge: 30, rushHours: [[7, 9], [17, 19]],     // local hours [from, to)
    shortTripKm: 2.5,
    nearbyKm: 1, nearbyDiscountPct: 30,                       // short hop: cheaper base fare
    stopFee: 60,                                              // multi-stop errands: per extra stop beyond two
  },
  routing: {
    enabled: true, baseUrl: 'https://routing.openstreetmap.de', timeoutMs: 4000, cacheMinutes: 10,
    profiles: { foot: 'routed-foot', bicycle: 'routed-bike', boda: 'routed-car', tuktuk: 'routed-car', mkokoteni: 'routed-foot', pickup: 'routed-car', canter: 'routed-car' },
  },
  speeds: {
    kmh: { foot: 4.5, bicycle: 11, boda: 22, tuktuk: 18, mkokoteni: 4, pickup: 24, canter: 22 },   // urban average
    dwellShopMin: 6, dwellHandoverMin: 3, dispatchMin: 5,
  },
  geocoding: { enabled: false, baseUrl: 'https://nominatim.openstreetmap.org', userAgent: 'Shughuli/1.0 (+https://shughuli.app; support@shughuli.app)', viewbox: '35.95,-0.20,36.20,-0.40', cacheMinutes: 1440 },
  commission: { starter: 15, pro: 10, business: 7 },            // % platform keeps of delivery/service price
  tiers: { pro: { minJobs: 25, minRating: 4.5 }, business: { minJobs: 50, minRating: 4.7 } },
  payouts: { minAmount: 500 },
  orders: { cancelWindowMinutes: 5,
    dispatchRadiusKm: 1,            // riders can accept only when this close to the pickup (heavy vehicles x3)
    dispatchExpandAfterMin: 5, dispatchExpandKm: 5,   // nobody near after N minutes: widen (0 = never widen)
    nearbyViewKm: 8,                // riders see (locked) jobs up to this far
    serviceStart: '06:00', serviceEnd: '22:00', minWindowMinutes: 30, minLeadMinutes: 30, maxDaysAhead: 14, dispatchLeadMinutes: 45,
    maxCashOrder: 20000, riderCashLimit: 5000,        // 0 = no limit
    laundryPrepHours: { standard: 48, express: 24 }, expressMultiplier: 1.25, maxBudgetOverrunPct: 0 },
  payments: {
    collection: { mode: 'platform', allowSelfCollect: true, directCommission: 'none', riderMayConfirmDirect: false },
    release: { itemsTo: 'pickup_confirmed', pickupCheck: 'optional', requireReceiptCustom: true },
    payout: { shop: 'manual', rider: 'request', dailyHour: 18, minShop: 200, minRider: 100, autoB2c: false },
    display: { showCommission: true, showBreakdown: true },
  },
  mpesa: { mode: '', shortcode: '', transactionType: '', consumerKey: '', consumerSecret: '', passkey: '', callbackSecret: '', b2c: { shortcode: '', initiatorName: '', securityCredential: '', commandId: 'BusinessPayment' } },
  costs: { fuelPricePerLitre: 190, kmPerLitre: { foot: 0, bicycle: 0, boda: 35, tuktuk: 20, mkokoteni: 0, pickup: 10, canter: 5 }, laborRatePerHour: 100, maintenancePerKm: 3 },
  flags: { liveEnabled: true, adsEnabled: true, cashOnDelivery: true, walletEnabled: true, registrationOpen: true },
}

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v)
const deepMerge = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = isObj(v) && isObj(o[k]) ? deepMerge(o[k], v) : v; return o }

let cache = null
let cachedAt = 0

export async function getSettings(force = false) {
  if (!force && cache && Date.now() - cachedAt < 15000) return cache
  const rows = await q('select key, value from settings')
  const out = structuredClone(DEFAULT_SETTINGS)
  for (const r of rows) out[r.key] = isObj(r.value) ? (r.key === 'modes' ? { ...out[r.key], ...r.value } : deepMerge(out[r.key] || {}, r.value)) : r.value
  cache = out
  cachedAt = Date.now()
  return out
}

export async function setSetting(key, value, userId = null) {
  if (!(key in DEFAULT_SETTINGS)) throw new Error(`Unknown setting group: ${key}`)
  await exec(
    `insert into settings(key, value, updated_by) values ($1, $2::jsonb, $3)
     on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by`,
    [key, JSON.stringify(value), userId]
  )
  cache = null
}
