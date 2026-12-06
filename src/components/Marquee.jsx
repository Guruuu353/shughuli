import React, { useEffect, useRef } from 'react'

// Horizontally auto-scrolling row (marquee). Pauses on hover / touch / drag / focus and resumes from wherever the user left it.
// The list is rendered twice so it loops; native scrolling is kept so swiping and trackpads work.
export default function Marquee({ children, speed = 28, label }) {
  const el = useRef(null)
  const st = useRef({ pos: 0, last: 0, paused: false, resumeAt: 0 })
  useEffect(() => {
    const node = el.current
    if (!node || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const s = st.current
    let raf = 0, t0 = performance.now()
    const pause = () => { s.paused = true }
    const resume = (delay = 0) => { s.paused = false; s.resumeAt = performance.now() + delay }
    const touchEnd = () => resume(2500)
    node.addEventListener('mouseenter', pause); node.addEventListener('mouseleave', () => resume(300))
    node.addEventListener('pointerdown', pause); node.addEventListener('touchstart', pause, { passive: true })
    node.addEventListener('touchend', touchEnd); node.addEventListener('pointerup', (e) => e.pointerType !== 'mouse' && resume(2500))
    node.addEventListener('focusin', pause); node.addEventListener('focusout', () => resume(600))
    const tick = (t) => {
      const dt = Math.min(64, t - t0) / 1000; t0 = t
      if (Math.abs(node.scrollLeft - s.last) > 1.5) s.pos = node.scrollLeft // the user moved it: continue from there
      if (!s.paused && t >= s.resumeAt && !document.hidden) {
        s.pos += speed * dt
        const half = node.scrollWidth / 2
        if (half > 0 && s.pos >= half) s.pos -= half
        node.scrollLeft = s.pos
      }
      s.last = node.scrollLeft
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [speed])
  return (
    <div className="marquee" ref={el} role="group" aria-label={label}>
      <div className="marquee-in">{children}</div>
      <div className="marquee-in" aria-hidden="true">{children}</div>
    </div>
  )
}
