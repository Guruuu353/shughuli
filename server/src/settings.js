import { q, exec } from './db.js'

export const DEFAULT_SETTINGS = {
  app: {
    name: 'Shughuli', tagline: 'Every errand in Nakuru, sorted.', city: 'Nakuru',
    supportPhone: '', whatsapp: '', email: '',
    company: { name: '', address: '', kraPin: '', dataProtectionRegNo: '' },
  },
  modes: {
    foot: { label: 'On foot', emoji: '🚶', base: 80, perKm: 30, freeKm: 1, maxKm: 3, speed: 5, note: 'Short errands within the CBD' },
    bicycle: { label: 'Bicycle', emoji: '🚲', base: 100, perKm: 25, freeKm: 1, maxKm: 7, speed: 12, note: 'Cheap and quick in town' },
    boda: { label: 'Boda boda', emoji: '🏍️', base: 150, perKm: 35, freeKm: 1, maxKm: 30, speed: 25, note: 'Fastest for parcels and shopping' },
    tuktuk: { label: 'Tuk-tuk', emoji: '🛺', base: 250, perKm: 50, freeKm: 1, maxKm: 25, speed: 22, note: 'Medium loads, 2–3 bags' },
    mkokoteni: { label: 'Mkokoteni', emoji: '🛒', base: 300, perKm: 60, freeKm: 1, maxKm: 4, speed: 4, note: 'Cement, sacks, furniture within town' },
    pickup: { label: 'Pickup truck', emoji: '🛻', base: 900, perKm: 90, freeKm: 2, maxKm: 80, speed: 30, note: 'Building materials, farm produce' },
    canter: { label: 'Canter lorry', emoji: '🚚', base: 2500, perKm: 150, freeKm: 2, maxKm: 150, speed: 28, note: 'Moving house, bulk deliveries' },
  },
  pricing: { serviceFeePct: 6, roadFactor: 1.3, roundTo: 10, rushMultiplier: 1.4, nightSurcharge: 50, nightStartHour: 20, nightEndHour: 6 },
  commission: { starter: 15, pro: 10, business: 7 },            // % platform keeps of delivery/service price
  tiers: { pro: { minJobs: 25, minRating: 4.5 }, business: { minJobs: 50, minRating: 4.7 } },
  payouts: { minAmount: 500 },
  orders: { cancelWindowMinutes: 5, dispatchRadiusKm: 8, laundryPrepHours: { standard: 48, express: 24 }, expressMultiplier: 1.25, maxBudgetOverrunPct: 0 },
  flags: { liveEnabled: true, adsEnabled: true, cashOnDelivery: true, walletEnabled: true, registrationOpen: true },
}

let cache = null
let cachedAt = 0

export async function getSettings(force = false) {
  if (!force && cache && Date.now() - cachedAt < 15000) return cache
  const rows = await q('select key, value from settings')
  const out = structuredClone(DEFAULT_SETTINGS)
  for (const r of rows) out[r.key] = typeof r.value === 'object' && !Array.isArray(r.value) ? { ...out[r.key], ...r.value } : r.value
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
