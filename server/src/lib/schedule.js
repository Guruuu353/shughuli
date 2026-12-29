// Delivery windows in Nakuru time. Kenya is UTC+3 all year (no daylight saving), so a fixed offset is exact.
import { invalid } from './errors.js'

export const TZ_MS = 3 * 3600_000
export const localParts = (d = new Date()) => {
  const x = new Date(d.getTime() + TZ_MS)
  return { date: x.toISOString().slice(0, 10), hour: x.getUTCHours(), minute: x.getUTCMinutes() }
}
const at = (date, hhmm) => new Date(Date.parse(`${date}T${hhmm}:00Z`) - TZ_MS)
const addDays = (date, n) => new Date(Date.parse(date + 'T00:00:00Z') + n * 86400_000).toISOString().slice(0, 10)
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
// old clients send slot labels such as "10am–12pm"
const LEGACY = { '8–10am': ['08:00', '10:00'], '10am–12pm': ['10:00', '12:00'], '12–2pm': ['12:00', '14:00'], '2–4pm': ['14:00', '16:00'], '4–6pm': ['16:00', '18:00'], '6–8pm': ['18:00', '20:00'] }

/** Validate the requested delivery time. Returns { day, slot, fromAt, toAt } (null times = as soon as possible). */
export function resolveWhen(when, s, now = new Date()) {
  const w = typeof when === 'string' ? { day: when } : when || { day: 'asap' }
  if (!w.day || w.day === 'asap') return { day: 'asap', slot: null, fromAt: null, toAt: null }
  const bad = (msg) => invalid(msg, { when: msg })
  const today = localParts(now).date
  const date = w.day === 'today' ? today : w.day === 'tomorrow' ? addDays(today, 1) : w.day === 'date' ? w.date : null
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date + 'T00:00:00Z'))) throw bad('Choose a delivery date')
  const [from, to] = w.from && w.to ? [w.from, w.to] : LEGACY[w.slot] || []
  if (!HHMM.test(from || '') || !HHMM.test(to || '')) throw bad('Choose the time you want it: from and to')
  const { serviceStart = '06:00', serviceEnd = '22:00', minWindowMinutes = 30, minLeadMinutes = 30, maxDaysAhead = 14 } = s.orders
  if (from < serviceStart || to > serviceEnd) throw bad(`We deliver between ${serviceStart} and ${serviceEnd}`)
  const fromAt = at(date, from), toAt = at(date, to)
  if (toAt - fromAt < minWindowMinutes * 60_000) throw bad(`The end time must be at least ${minWindowMinutes} minutes after the start`)
  if (toAt - now < minLeadMinutes * 60_000) throw bad(date < today || toAt < now ? 'That time has already passed. Pick a later time or another day.' : `That is too soon. Pick a time ending at least ${minLeadMinutes} minutes from now, or choose ASAP.`)
  if (date > addDays(today, maxDaysAhead)) throw bad(`You can book up to ${maxDaysAhead} days ahead`)
  return { day: date === today ? 'today' : date === addDays(today, 1) ? 'tomorrow' : date, slot: `${from}–${to}`, fromAt, toAt }
}

/** asap | scheduled | due (window opens within the hour) | overdue | null (finished) */
export function urgencyOf(o, now = new Date()) {
  if (['delivered', 'cancelled'].includes(o.status)) return null
  if (!o.scheduledTo) return 'asap'
  if (now > new Date(o.scheduledTo)) return 'overdue'
  return new Date(o.scheduledFrom) - now <= 60 * 60_000 ? 'due' : 'scheduled'
}
export const windowText = (o) => (o.scheduledFrom ? `${localParts(new Date(o.scheduledFrom)).date} ${o.whenSlot}` : 'As soon as possible')
