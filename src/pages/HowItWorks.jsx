import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

// Swipeable "How it works" deck for customers, providers and riders. Illustrations are CSS/SVG phone mock-ups (no images).
const Map = () => (
  <svg className="mk-map" viewBox="0 0 200 110" aria-hidden="true">
    <rect width="200" height="110" fill="#E8F1EC" />
    <path d="M0 80 L70 70 L120 90 L200 60 M40 0 L55 110 M120 0 L135 110 M0 30 L200 40" stroke="#fff" strokeWidth="6" fill="none" />
    <path className="mk-route" d="M28 88 C60 60 80 78 110 52 S160 40 176 22" stroke="#0B6B4B" strokeWidth="3.5" fill="none" strokeLinecap="round" />
    <circle cx="28" cy="88" r="6" fill="#fff" stroke="#0B6B4B" strokeWidth="3" /><circle cx="176" cy="22" r="6" fill="#0B6B4B" />
    <g className="mk-rider"><circle cx="100" cy="60" r="9" fill="#F5A524" stroke="#fff" strokeWidth="2" /><text x="100" y="64" fontSize="10" textAnchor="middle">🏍️</text></g>
  </svg>
)
function Phone({ m }) {
  return (
    <div className="mk-phone" aria-hidden="true">
      <div className="mk-notch" />
      <div className="mk-head">{m.head}</div>
      {m.map && <Map />}
      {m.tiles && <div className="mk-tiles">{m.tiles.map(([e, l], i) => <span key={i} style={{ '--i': i }}><b>{e}</b>{l}</span>)}</div>}
      {m.rows && <div className="mk-rows">{m.rows.map(([e, l, s, b], i) => <div key={i} style={{ '--i': i }}><b>{e}</b><span><i>{l}</i><small>{s}</small></span>{b && <em>{b}</em>}</div>)}</div>}
      {m.code && <div className="mk-code">{m.code.split('').map((c, i) => <b key={i}>{c}</b>)}</div>}
      {m.cta && <div className="mk-cta">{m.cta}</div>}
    </div>
  )
}

export const DECKS = {
  customer: { label: 'Customer', emoji: '🛍️', slides: [
    { t: 'Pick an errand', d: 'Laundry, groceries, gas, hardware, clothes, tech, business runs and more. One tap from the home screen.', m: { head: 'Shughuli · Nakuru', tiles: [['🧺', 'Laundry'], ['🛍️', 'Groceries'], ['🔥', 'Gas'], ['👗', 'Fashion'], ['📱', 'Tech'], ['💼', 'Business'], ['📦', 'Parcels'], ['✨', 'Anything']] } },
    { t: 'Choose the place and your address', d: 'Pick a shop or type your own. Set your estate, drag the pin to your gate and add the house number once. We remember it.', m: { head: 'Where to?', map: true, rows: [['🏪', 'Naivas Naka', '1.2 km · open', '★ 4.6'], ['🏠', 'Home · Naka Phase 2', 'Unit B4, 2nd floor', '✓']] } },
    { t: 'See the price before you pay', d: 'Every vehicle shows its price and time. We recommend the best one and show the full fee breakdown: base, distance, items and surcharges.', m: { head: 'Vehicle & price', rows: [['🏍️', 'Boda boda', 'Recommended · ~18 min', 'KES 190'], ['🛺', 'Tuk-tuk', '~22 min', 'KES 330'], ['🛻', 'Pickup', 'Too light a load', '—']], cta: 'Continue →' } },
    { t: 'Pay with M-Pesa, wallet or cash', d: 'Item money is held safely and any unused part is refunded. You see exactly where your money goes.', m: { head: 'Review & pay', rows: [['🏪', 'Items', 'Held until collected', 'KES 1,200'], ['🏍️', 'Delivery', 'Goes to your rider', 'KES 190'], ['🏦', 'Service fee', 'Runs the app', 'KES 15']], cta: 'Pay with M-Pesa' } },
    { t: 'Watch your runner live', d: 'The map shows the real road route from rider to shop to you, with a time estimate for each part.', m: { head: 'Track order', map: true, rows: [['🏍️', 'Rider → shop', '~6 min', ''], ['🏠', 'Shop → you', '~14 min', '']] } },
    { t: 'Safe handover and rating', d: 'Give the 4-digit code only when you receive your order, then rate the shop and rider.', m: { head: 'Handover code', code: '4827', rows: [['⭐', 'Rate your order', 'Shop and rider', '']] } },
  ] },
  provider: { label: 'Shop & provider', emoji: '🏪', slides: [
    { t: 'Apply and get verified', d: 'Add your business, location, documents and payment details. Our team reviews it, usually within a day.', m: { head: 'Become a partner', rows: [['📝', 'Business details', 'Name, area, categories', '✓'], ['📎', 'Documents', 'ID, permit, photos', '✓'], ['⏳', 'Review', 'We will call you', '']] } },
    { t: 'Build your price list', d: 'Add items and prices, opening hours and photos. Customers can order straight from your list.', m: { head: 'My catalogue', rows: [['🥖', 'Bread 400g', 'Bakery', 'KES 70'], ['🥛', 'Fresh milk', '500 ml', 'KES 70'], ['🍚', 'Rice 1kg', 'Staples', 'KES 210']], cta: '＋ Add item' } },
    { t: 'Accept orders instantly', d: 'New orders ring on your dashboard. Accept, prepare, then mark ready and a nearby rider is dispatched.', m: { head: 'New order', rows: [['🔔', 'Order #K7Q2', '3 items · KES 1,200', 'NEW'], ['✅', 'Accept', 'Prep time 10 min', '']], cta: 'Accept order' } },
    { t: 'Get paid', d: 'Item money is released when the rider collects, or customers pay your till directly. Request payouts to M-Pesa any time.', m: { head: 'Earnings', rows: [['💰', 'This week', '14 orders', 'KES 18,400'], ['📤', 'Payout', 'To M-Pesa 07••', 'Requested']] } },
    { t: 'Grow with posts and live', d: 'Post offers, go live to show your shop and climb to Pro and Business tiers with lower commission.', m: { head: 'Grow', rows: [['🎬', 'Post an offer', 'Reach nearby customers', ''], ['🔴', 'Go live', 'Show your products', ''], ['🏅', 'Pro tier', '25 jobs, 4.5★', '']] } },
  ] },
  rider: { label: 'Rider', emoji: '🏍️', slides: [
    { t: 'Register your vehicle', d: 'Boda, bicycle, tuk-tuk, pickup or lorry. Add your documents and the vehicle you ride today.', m: { head: 'My vehicle', rows: [['🏍️', 'Boda boda', 'KBZ 123A · Honda', 'Active'], ['📎', 'Licence & insurance', 'Uploaded', '✓']] } },
    { t: 'Go online and get jobs', d: 'Turn on location and go online. Nearby jobs appear with the pickup, drop-off and your earnings.', m: { head: 'Open jobs', map: true, rows: [['📦', 'Naka → Milimani', '4.8 km', 'KES 150']], cta: 'Accept job' } },
    { t: 'Follow the road route', d: 'Real road routes and live ETA guide you to the shop, then to the customer.', m: { head: 'Active job', map: true, rows: [['🅰️', 'Pickup: Naivas', '6 min', ''], ['🏠', 'Deliver: Naka Phase 2', '14 min', '']] } },
    { t: 'Handover with a code', d: 'Ask the customer for the 4-digit code at delivery. Take a receipt photo for shop purchases.', m: { head: 'Deliver', code: '••••', rows: [['📸', 'Receipt photo', 'For purchases', '']], cta: 'Confirm delivery' } },
    { t: 'Earn and cash out', d: 'Delivery fees reach your wallet when jobs finish. Request a payout to M-Pesa from your earnings page.', m: { head: 'Earnings', rows: [['💰', 'Today', '6 jobs', 'KES 1,240'], ['📤', 'Cash out', 'M-Pesa', '']] } },
  ] },
}

export function Deck({ role = 'customer', onDone, onSkip, compact = false, doneLabel = 'Get started' }) {
  const deck = DECKS[role]
  const ref = useRef(null)
  const [i, setI] = useState(0)
  const n = deck.slides.length
  const go = useCallback((k) => {
    const el = ref.current
    if (!el) return
    const t = Math.max(0, Math.min(n - 1, k))
    el.scrollTo({ left: t * el.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    setI(t)
  }, [n])
  useEffect(() => { setI(0); ref.current?.scrollTo({ left: 0 }) }, [role])
  const onScroll = () => { const el = ref.current; if (el) setI(Math.round(el.scrollLeft / el.clientWidth)) }
  const key = (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); go(i + 1) } else if (e.key === 'ArrowLeft') { e.preventDefault(); go(i - 1) } else if (e.key === 'Home') go(0); else if (e.key === 'End') go(n - 1) }
  const last = i === n - 1
  return (
    <div className={'deck ' + (compact ? 'compact' : '')} role="region" aria-roledescription="carousel" aria-label={`How it works for ${deck.label}`} tabIndex={0} onKeyDown={key}>
      <div className="deck-track" ref={ref} onScroll={onScroll}>
        {deck.slides.map((s, k) => (
          <section key={k} className={'deck-slide ' + (k === i ? 'now' : '')} aria-roledescription="slide" aria-label={`${k + 1} of ${n}`}>
            <Phone m={s.m} />
            <div className="deck-copy"><span className="deck-step">Step {k + 1} of {n}</span><h2>{s.t}</h2><p>{s.d}</p></div>
          </section>
        ))}
      </div>
      <div className="dots deck-dots" role="tablist" aria-label="Slides">
        {deck.slides.map((_, k) => <button key={k} type="button" role="tab" aria-selected={k === i} aria-label={`Go to slide ${k + 1}`} className={k === i ? 'on' : ''} onClick={() => go(k)} />)}
      </div>
      <div className="deck-nav">
        {onSkip && !last ? <button type="button" className="linkbtn" onClick={onSkip}>Skip</button> : <button type="button" className="linkbtn" onClick={() => go(i - 1)} disabled={i === 0}>← Back</button>}
        <button type="button" className="btn" onClick={() => (last ? onDone?.() : go(i + 1))}>{last ? doneLabel : 'Next →'}</button>
      </div>
    </div>
  )
}

export default function HowItWorks() {
  const nav = useNavigate()
  const [role, setRole] = useState('customer')
  return (
    <div className="page prose-wrap">
      <button className="back" onClick={() => (window.history.length > 1 ? nav(-1) : nav('/'))}>← Back</button>
      <h1 className="h1">How Shughuli works</h1>
      <div className="seg full" role="tablist" aria-label="Who are you?">
        {Object.entries(DECKS).map(([k, d]) => <button key={k} type="button" role="tab" aria-selected={role === k} className={role === k ? 'on' : ''} onClick={() => setRole(k)}>{d.emoji} {d.label}</button>)}
      </div>
      <Deck role={role} onDone={() => nav(role === 'customer' ? '/explore' : '/partner')} doneLabel={role === 'customer' ? 'Start an errand' : 'Become a partner'} />
      <div className="row between small"><Link to="/page/how-to-use" className="linkbtn">Read the written guide</Link><Link to="/page/faq" className="linkbtn">FAQ</Link></div>
    </div>
  )
}
