// Turns an order's delivery window into words and a colour: ASAP, booked, due soon or late.
import { clock } from '../components/WhenPick'

export function windowLabel(when) {
  if (!when || when.day === 'asap' || !when.from) return 'As soon as possible'
  const d = new Date(when.from)
  const day = d.toDateString() === new Date().toDateString() ? 'Today' : d.toDateString() === new Date(Date.now() + 86400000).toDateString() ? 'Tomorrow' : d.toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Africa/Nairobi' })
  const t = (x) => clock(new Date(x).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Nairobi' }))
  return `${day}, ${t(when.from)}–${t(when.to)}`
}
export const URGENCY = {
  asap: { cls: 'urg-now', text: 'ASAP' }, due: { cls: 'urg-now', text: 'Due soon' }, scheduled: { cls: 'urg-later', text: 'Booked' }, overdue: { cls: 'urg-late', text: 'Overdue' },
}
