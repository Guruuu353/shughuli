// Slides a row in the first time it comes on screen.
import React, { useEffect, useRef, useState } from 'react'

export function Reveal({ i = 0, children }) {
  const el = useRef(null)
  const [on, setOn] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (on) return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setOn(true) }, { rootMargin: '0px 0px -20px 0px' })
    io.observe(el.current)
    return () => io.disconnect()
  }, [on])
  return <div ref={el} className={'reveal' + (on ? ' in' : '')} style={{ '--i': i % 6 }}>{children}</div>
}
