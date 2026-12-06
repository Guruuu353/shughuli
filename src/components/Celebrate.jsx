import React, { useEffect, useState } from 'react'

const COLORS = ['#0B6B4B', '#F5A524', '#E5484D', '#3B82F6', '#8B5CF6', '#14B8A6']
// Animated success tick with a short confetti burst (CSS only; disabled by prefers-reduced-motion, the tick stays).
export function Tick({ size = 64 }) {
  return (
    <svg className="tick-svg" width={size} height={size} viewBox="0 0 52 52" aria-hidden="true">
      <circle className="tick-c" cx="26" cy="26" r="24" fill="none" strokeWidth="3" />
      <path className="tick-p" fill="none" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" d="M14 27l8 8 16-17" />
    </svg>
  )
}
export function Confetti({ n = 36 }) {
  const [on, setOn] = useState(true)
  useEffect(() => { const t = setTimeout(() => setOn(false), 3200); return () => clearTimeout(t) }, [])
  if (!on) return null
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <i key={i} style={{ left: `${(i * 97) % 100}%`, background: COLORS[i % COLORS.length], animationDelay: `${(i % 9) * 0.07}s`, animationDuration: `${1.6 + (i % 5) * 0.25}s`, '--dx': `${((i * 37) % 80) - 40}px`, '--rot': `${(i * 53) % 360}deg` }} />
      ))}
    </div>
  )
}
export default function Celebrate({ title = 'Order placed!', sub }) {
  return (
    <div className="celebrate card center" role="status">
      <Confetti /><Tick /><b>{title}</b>{sub && <span className="muted small">{sub}</span>}
    </div>
  )
}
