import React, { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { money } from '../lib/geo'
import { useStore } from '../lib/store'

export const Stars = ({ value = 0, size = 14 }) => {
  const n = Math.round(Number(value) || 0)
  return (
    <span className="stars" style={{ fontSize: size }} role="img" aria-label={`${Number(value || 0).toFixed(1)} out of 5`}>
      {'★'.repeat(n)}<span className="dim">{'★'.repeat(5 - n)}</span>
    </span>
  )
}

export function Sheet({ title, onClose, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const prev = document.activeElement
    const k = (e) => { if (e.key === 'Escape') onClose?.() }
    document.addEventListener('keydown', k)
    ref.current?.focus()
    return () => { document.removeEventListener('keydown', k); prev?.focus?.() }
  }, [onClose])
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-h"><b>{title}</b><button className="x" onClick={onClose} aria-label="Close">✕</button></div>
        {children}
      </div>
    </div>
  )
}

export function Empty({ emoji = '🫙', text, children }) {
  return <div className="empty"><div style={{ fontSize: 42 }} aria-hidden="true">{emoji}</div><p>{text}</p>{children}</div>
}

export const Skeleton = ({ h = 70, n = 1, r = 16 }) => (
  <>{Array.from({ length: n }, (_, i) => <div key={i} className="skel" style={{ height: h, borderRadius: r }} aria-hidden="true" />)}</>
)

export function ErrorBox({ error, onRetry }) {
  if (!error) return null
  return (
    <div className="err-box" role="alert">
      <div>{error.message || 'Something went wrong.'}</div>
      {onRetry && <button className="linkbtn" style={{ marginTop: 6 }} onClick={onRetry}>Try again</button>}
    </div>
  )
}

export function Toasts() {
  const { toasts } = useStore()
  return <div className="toasts" aria-live="polite">{toasts.map((t) => <div key={t.id} className={'toast ' + t.kind}>{t.msg}</div>)}</div>
}

export function Avatar({ src, emoji, size, cls = '' }) {
  const [bad, setBad] = React.useState(false)
  return (
    <div className={'avatar ' + cls} style={size ? { width: size, height: size } : undefined}>
      {src && !bad ? <img src={src} alt="" loading="lazy" onError={() => setBad(true)} /> : <span aria-hidden="true">{emoji || '🏪'}</span>}
    </div>
  )
}

export function ProviderCard({ p, cat }) {
  const { cat: catOf, catName } = useStore()
  const c = catOf(cat || p.categories?.[0])
  return (
    <Link to={`/p/${p.id}`} className="card prov">
      <Avatar src={p.logoUrl} emoji={c?.emoji} />
      <div className="grow">
        <div className="row between">
          <b className="name">{p.businessName} {p.verified && <span className="tick" title="Verified">✔</span>}</b>
          {!p.acceptingOrders && <span className="chip sm">Closed</span>}
        </div>
        <div className="row gap6 small muted">
          {p.ratingCount > 0 ? <><Stars value={p.rating} /> <span>{Number(p.rating).toFixed(1)}</span> · <span>{p.ratingCount} reviews</span></> : <span>New</span>}
          {p.distanceKm != null && <span>· {Number(p.distanceKm).toFixed(1)} km</span>}
        </div>
        <div className="chips">{(p.categories || []).slice(0, 3).map((id) => <span key={id} className="chip sm">{catName(catOf(id)).split(' ')[0] || id}</span>)}</div>
        <div className="row between small">
          <span className="muted">{p.jobsDone || 0} jobs</span>
          {p.fromPrice != null && <b className="green">from {money(p.fromPrice)}</b>}
        </div>
      </div>
    </Link>
  )
}

// Share via Web Share API, else copy link / WhatsApp
export async function shareLink({ title, text, url }, toast) {
  const u = url || window.location.href
  try {
    if (navigator.share) { await navigator.share({ title, text, url: u }); return }
  } catch (e) { if (e.name === 'AbortError') return }
  try { await navigator.clipboard.writeText(u); toast?.('Link copied', 'ok') } catch { window.prompt('Copy this link', u) }
}
export const whatsappShare = (text, url) => `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`

export function BannerCard({ b, onClick }) {
  // Banners made in the studio already carry their words: show the whole design, without text on top.
  const design = /#design$/.test(b.imageUrl || '')
  return (
    <Link to={b.linkUrl?.startsWith('/') ? b.linkUrl : '#'} onClick={(e) => { if (b.linkUrl && !b.linkUrl.startsWith('/')) { e.preventDefault(); window.open(b.linkUrl, '_blank', 'noopener') } onClick?.(b) }}
      className={'banner' + (design ? ' design' : '')} aria-label={design ? b.title : undefined}
      style={design ? undefined : { background: b.imageUrl ? `linear-gradient(0deg,rgba(0,0,0,.45),rgba(0,0,0,.1)),url(${b.imageUrl}) center/cover` : b.bg || 'var(--g)' }}>
      {design ? <img src={b.imageUrl} alt="" /> : <>
        <b>{b.title}</b>
        {b.subtitle && <span>{b.subtitle}</span>}
        {b.ctaLabel && <em className="btn sm">{b.ctaLabel} →</em>}
      </>}
    </Link>
  )
}
