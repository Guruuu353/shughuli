// "When do you want it?" ASAP, or a from–to window today, tomorrow or on a chosen date. All times are Nakuru time (UTC+3).
import React from 'react'

const TZ = 3 * 3600_000
const nowLocal = () => new Date(Date.now() + TZ)
export const todayStr = () => nowLocal().toISOString().slice(0, 10)
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400_000).toISOString().slice(0, 10)
const mins = (hhmm) => +hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5)
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export const clock = (t) => { const h = +t.slice(0, 2); return `${h % 12 || 12}${t.slice(3, 5) === '00' ? '' : ':' + t.slice(3, 5)}${h < 12 ? 'am' : 'pm'}` }
const rules = (cfg) => ({ serviceStart: '06:00', serviceEnd: '22:00', minWindowMinutes: 30, minLeadMinutes: 30, maxDaysAhead: 14, ...(cfg?.orders || {}) })
const dateOf = (w) => (w.day === 'today' ? todayStr() : w.day === 'tomorrow' ? addDays(todayStr(), 1) : w.date)

export function whenError(w, cfg) {
  if (!w || w.day === 'asap') return ''
  const r = rules(cfg), date = dateOf(w)
  if (!date) return 'Choose a date'
  if (date < todayStr()) return 'That date has passed'
  if (date > addDays(todayStr(), r.maxDaysAhead)) return `You can book up to ${r.maxDaysAhead} days ahead`
  if (!w.from || !w.to) return 'Choose the time: from and to'
  if (w.from < r.serviceStart || w.to > r.serviceEnd) return `We deliver between ${clock(r.serviceStart)} and ${clock(r.serviceEnd)}`
  if (mins(w.to) - mins(w.from) < r.minWindowMinutes) return `"To" must be at least ${r.minWindowMinutes} minutes after "From"`
  const n = nowLocal(), nowM = n.getUTCHours() * 60 + n.getUTCMinutes()
  if (date === todayStr() && mins(w.to) - nowM < r.minLeadMinutes) return 'That time has passed or is too soon today. Pick later, another day, or ASAP.'
  return ''
}
export const whenBody = (w) => (w.day === 'asap' ? { day: 'asap' } : { day: w.day, ...(w.day === 'date' ? { date: w.date } : {}), from: w.from, to: w.to })
export function whenLabel(w) {
  if (!w || w.day === 'asap') return 'As soon as possible'
  const day = w.day === 'today' ? 'Today' : w.day === 'tomorrow' ? 'Tomorrow' : w.date ? new Date(w.date + 'T12:00:00Z').toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short' }) : 'Pick a date'
  return w.from && w.to ? `${day}, ${clock(w.from)}–${clock(w.to)}` : day
}

export default function WhenPick({ value, onChange, cfg, label = 'When do you want it?' }) {
  const r = rules(cfg)
  const err = whenError(value, cfg)
  const n = nowLocal(), nowM = n.getUTCHours() * 60 + n.getUTCMinutes()
  const earliest = (day) => Math.max(mins(r.serviceStart), day === 'today' ? Math.ceil((nowM + r.minLeadMinutes) / 30) * 30 : mins(r.serviceStart))
  const windows = (day) => {
    const out = []
    for (let m = earliest(day); m + 60 <= mins(r.serviceEnd) && out.length < 16; m += 60) out.push([hhmm(m), hhmm(m + 60)])
    return out
  }
  const setDay = (day) => {
    if (day === 'asap') return onChange({ day })
    const first = windows(day === 'today' ? 'today' : 'tomorrow')[day === 'today' ? 0 : 3]
    const keep = value.from && value.to && (day !== 'today' || mins(value.from) >= nowM)
    onChange({ day, date: day === 'date' ? value.date || addDays(todayStr(), 2) : undefined, from: keep ? value.from : first?.[0] || '', to: keep ? value.to : first?.[1] || '' })
  }
  return (
    <div className={'field ' + (err ? 'invalid' : '')} data-testid="when-pick">
      <label>{label}</label>
      <div className="seg full">{[['asap', 'ASAP'], ['today', 'Today'], ['tomorrow', 'Tomorrow'], ['date', 'Pick date']].map(([k, l]) => <button type="button" key={k} className={value.day === k ? 'on' : ''} onClick={() => setDay(k)}>{l}</button>)}</div>
      {value.day === 'date' && <input type="date" aria-label="Delivery date" min={todayStr()} max={addDays(todayStr(), r.maxDaysAhead)} value={value.date || ''} onChange={(e) => onChange({ ...value, date: e.target.value })} />}
      {value.day !== 'asap' && (
        <>
          <div className="hscroll chips-row">{windows(value.day === 'today' ? 'today' : 'tomorrow').map(([a, b]) => <button type="button" key={a} className={'chip ' + (value.from === a && value.to === b ? 'on' : '')} onClick={() => onChange({ ...value, from: a, to: b })}>{clock(a)}–{clock(b)}</button>)}</div>
          <div className="xrow2">
            <label className="small">From<input type="time" step="900" value={value.from || ''} onChange={(e) => onChange({ ...value, from: e.target.value })} /></label>
            <label className="small">To<input type="time" step="900" value={value.to || ''} onChange={(e) => onChange({ ...value, to: e.target.value })} /></label>
          </div>
          {!err && <span className="small muted">⏰ {whenLabel(value)}. The shop and rider are reminded before the time runs out.</span>}
        </>
      )}
      {err && <span className="field-err" role="alert">{err}</span>}
    </div>
  )
}
