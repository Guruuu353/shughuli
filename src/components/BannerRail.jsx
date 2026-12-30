// Banners that move on by themselves and loop. Any touch, hover or focus pauses them; they carry on after a quiet moment.
import React, { useEffect, useRef, useState } from 'react'
import { BannerCard } from './ui'

export default function BannerRail({ items, cls = '', onClick, every = 4500, idle = 6000 }) {
  const el = useRef(null)
  const hold = useRef(0) // time before which nothing moves by itself
  const [at, setAt] = useState(0)
  const n = items.length
  const go = (i) => {
    const box = el.current; const card = box?.children[i]
    if (card) box.scrollTo({ left: card.offsetLeft - box.children[0].offsetLeft, behavior: 'smooth' })
  }
  const current = () => {
    const box = el.current; if (!box?.children.length) return 0
    if (box.scrollLeft + box.clientWidth >= box.scrollWidth - 4) return box.children.length - 1
    let best = 0
    ;[...box.children].forEach((c, i) => { if (Math.abs(c.offsetLeft - box.children[0].offsetLeft - box.scrollLeft) < Math.abs(box.children[best].offsetLeft - box.children[0].offsetLeft - box.scrollLeft)) best = i })
    return best
  }
  useEffect(() => {
    if (n < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const iv = setInterval(() => {
      if (document.hidden || Date.now() < hold.current) return
      const box = el.current; if (!box) return
      const atEnd = box.scrollLeft + box.clientWidth >= box.scrollWidth - 4
      go(atEnd ? 0 : (current() + 1) % n)
    }, every)
    return () => clearInterval(iv)
  }, [n, every])
  if (!n) return null
  const pause = () => { hold.current = Date.now() + idle }
  return (
    <div className={'banner-wrap ' + cls}>
      <div className="hscroll banners" ref={el} onScroll={() => setAt(current())} onPointerDown={pause} onPointerMove={pause} onTouchMove={pause} onTouchEnd={pause} onWheel={pause} onFocus={pause} onClick={pause}>
        {items.map((b) => <BannerCard key={b.id} b={b} onClick={onClick} />)}
      </div>
      {n > 1 && <div className="dots">{items.map((b, i) => <button type="button" key={b.id} className={i === at ? 'on' : ''} aria-label={`Banner ${i + 1} of ${n}`} onClick={() => { pause(); go(i) }} />)}</div>}
    </div>
  )
}
