import React, { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import { useAuth } from '../auth/AuthProvider'
import { useApi } from '../api/hooks'
import { api } from '../api/client'
import { useMyOrders } from '../lib/useOrders'
import { STATUS, isOpen } from '../lib/copy'
import { haversine, money } from '../lib/geo'
import { Avatar, ErrorBox, Skeleton, Stars } from '../components/ui'
import MapView from '../components/MapView'
import BannerRail from '../components/BannerRail'
import SearchBox from '../components/SearchBox'

// A friendly hello that knows the time of day
function greeting(lang, h = new Date().getHours()) {
  const k = h >= 5 && h < 12 ? 0 : h >= 12 && h < 17 ? 1 : h >= 17 && h < 21 ? 2 : 3
  const sw = lang === 'sw'
  return {
    hi: (sw ? ['Habari za asubuhi', 'Habari za mchana', 'Habari za jioni', 'Habari za usiku'] : ['Good morning', 'Good afternoon', 'Good evening', 'Hello'])[k],
    icon: ['🌅', '☀️', '🌇', '🌙'][k],
    line: (sw ? ['Umeamkaje? Tukufanyie nini leo?', 'Umeshakula? Tukuletee nini?', 'Pumzika, tutakufanyia shughuli zako.', 'Bado tuko. Unahitaji nini usiku huu?']
      : ['Hope you slept well. What can we run for you today?', 'Had lunch yet? Tell us what you need.', 'Put your feet up, we’ll do the running.', 'Working late? We can still help.'])[k],
  }
}

function ShopRail({ items, ranked }) {
  const { cat: catOf, catName } = useStore()
  return (
    <div className="rail">
      {items.map((p, i) => {
        const c = catOf(p.categories?.[0])
        const cover = p.coverUrl || p.logoUrl
        return (
          <Link key={p.id} to={`/p/${p.id}`} className="pcard">
            <div className="pcard-cover" style={{ '--h': (i * 67 + 150) % 360, ...(cover ? { backgroundImage: `url(${cover})` } : {}) }}>
              {!cover && <span aria-hidden="true">{c?.emoji || '🏪'}</span>}
              <span className="pcard-rank">{ranked ? `#${i + 1}` : 'NEW'}</span>
              <span className="pcard-rating">{p.ratingCount > 0 ? `★ ${Number(p.rating).toFixed(1)} (${p.ratingCount})` : 'Just joined'}</span>
            </div>
            <div className="pcard-body">
              <b>{p.businessName} {p.verified && <span className="tick" title="Verified">✔</span>}</b>
              <span className="small muted">{[c && catName(c), p.distanceKm != null && `${Number(p.distanceKm).toFixed(1)} km`].filter(Boolean).join(' · ')}</span>
              <span className="row between small"><span className={p.acceptingOrders ? 'green' : 'muted'}>{p.acceptingOrders ? '● Open' : '○ Closed'}</span>{p.fromPrice != null && <b>from {money(p.fromPrice)}</b>}</span>
            </div>
          </Link>
        )
      })}
    </div>
  )
}

function Points({ items, loading, pos }) {
  const km = (s) => haversine(pos, s)
  const list = [...items].sort((a, b) => km(a) - km(b))
  return (
    <>
      <div className="section-h"><h2>📮 Shughuli Points</h2><Link to="/stations">{list.length ? `All ${list.length}` : 'About'}</Link></div>
      <p className="muted small">Counters where you can leave or collect parcels and laundry, or meet your rider.</p>
      {loading && <Skeleton h={130} />}
      {list.length > 0 ? (
        <>
          <div className="rail">
            {list.slice(0, 8).map((s) => (
              <div key={s.id} className="point">
                <div className="row between"><b>🏪 {s.name}</b><span className="small muted">{km(s).toFixed(1)} km</span></div>
                <span className="small muted">{[s.address, s.hours].filter(Boolean).join(' · ')}</span>
                <div className="chips">{(s.services || []).slice(0, 4).map((x) => <span key={x} className="chip sm">{x}</span>)}</div>
                <div className="row gap8">
                  <Link className="btn sm" to={`/order/parcels?station=${s.id}`}>Send from here</Link>
                  <a className="btn sm ghost" href={`https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`} target="_blank" rel="noopener noreferrer">Directions</a>
                </div>
              </div>
            ))}
          </div>
          <MapView height={220} center={pos} zoom={12} fitKey={'h' + list.length + pos.lat} markers={list.map((s) => ({ lat: s.lat, lng: s.lng, emoji: '📮', label: s.name }))} />
        </>
      ) : !loading && (
        <div className="card note"><b>No Points near you yet</b><p className="small">Own a shop with a counter? Become the first Shughuli Point in your estate and earn on every parcel.</p><Link className="btn sm" to="/partner">Apply to be a Point</Link></div>
      )}
    </>
  )
}

function ProductRail({ title, items, badge, more }) {
  if (!items?.length) return null
  return (
    <>
      <div className="section-h"><h2>{title}</h2><Link to={more}>View more</Link></div>
      <div className="hscroll">
        {items.map((p) => (
          <Link key={p.id} to={p.categoryId ? `/order/${p.categoryId}?provider=${p.providerId}` : `/p/${p.providerId}`} className="card prod">
            <div className="prod-img" style={p.imageUrl ? { backgroundImage: `url(${p.imageUrl})` } : undefined} aria-hidden="true">{!p.imageUrl && '🛍️'}{badge && <span className="prod-badge">{badge}</span>}</div>
            <b className="prod-name">{p.name}</b>
            <span className="muted small">{p.providerName}</span>
            <span className="prod-price">{money(p.price)}{p.unit ? <small> / {p.unit}</small> : null}</span>
          </Link>
        ))}
        <Link to={more} className="card more-card">View more<span aria-hidden="true">→</span></Link>
      </div>
    </>
  )
}

function Banners({ items, cls }) {
  const seen = useRef(new Set())
  useEffect(() => { items.forEach((b) => { if (!seen.current.has(b.id)) { seen.current.add(b.id); api.post(`/banners/${b.id}/impression`).catch(() => {}) } }) }, [items])
  if (!items.length) return null
  return <BannerRail items={items} cls={cls} onClick={(b) => api.post(`/banners/${b.id}/click`).catch(() => {})} />
}

function Favs() {
  const { favs } = useStore()
  const [list, setList] = useState([])
  useEffect(() => {
    let off = false
    Promise.all(favs.slice(0, 8).map((id) => api.get(`/providers/${id}`).catch(() => null))).then((r) => { if (!off) setList(r.filter(Boolean)) })
    return () => { off = true }
  }, [favs.join(',')]) // eslint-disable-line
  if (!list.length) return null
  return (
    <>
      <div className="section-h"><h2>★ My places</h2></div>
      <div className="hscroll">
        {list.map((p, i) => <Link key={p.id} to={`/p/${p.id}`} className="favchip bubble" style={{ '--i': i }}><Avatar src={p.logoUrl} size={36} emoji="★" /><div><b>{p.businessName}</b><small>View & order →</small></div></Link>)}
      </div>
    </>
  )
}

export default function Home({ onPickLoc, askConsent }) {
  const { t, here, area, gps, catalog, catName, lang, prefs, set } = useStore()
  const { user, notifs } = useAuth()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const greet = greeting(lang)
  const pos = { lat: here.lat, lng: here.lng }
  const cats = catalog.categories
  const banners = useApi('/banners', { placement: 'home' })
  const top = useApi('/providers', { sort: 'rating', limit: 6, ...pos }, { deps: [here.lat, here.lng] })
  const fresh = useApi('/providers', { sort: 'new', limit: 12, ...pos }, { deps: [here.lat, here.lng] })
  const topProducts = useApi('/products', { sort: 'top', limit: 10 })
  const newProducts = useApi('/products', { sort: 'new', limit: 10 })
  const live = useApi('/live')
  const stations = useApi('/stations')
  const orders = useMyOrders('active')
  const activeList = (orders.data || []).filter(isOpen)
  const hero = (banners.data?.items || []).filter((b) => b.placement === 'home_hero')
  const mid = (banners.data?.items || []).filter((b) => b.placement !== 'home_hero')
  const [feat, setFeat] = useState(0)
  useEffect(() => { const n = (cats || []).length; if (!n) return; const iv = setInterval(() => setFeat((f) => (f + 5) % n), 6000); return () => clearInterval(iv) }, [cats?.length]) // eslint-disable-line
  // don't show the same business twice
  const newOnes = (fresh.data || []).filter((p) => !(top.data || []).some((t) => t.id === p.id))
  const showNudge = user && !user.locationConsent && !prefs.locAsked

  return (
    <div className="page">
      <div className="hero">
        <h1 className="greet">{greet.hi}{user ? `, ${user.name.split(' ')[0]}` : ''} <span className="wave" aria-hidden="true">{greet.icon}</span></h1>
        <p>{greet.line}</p>
        <SearchBox value={q} onChange={setQ} onSubmit={(term) => nav(`/explore?q=${encodeURIComponent(term)}`)} />
      </div>

      {showNudge && (
        <div className="card note">
          <b>📍 Get nearer results</b>
          <p className="small">Share your location while the app is open to see the closest shops and faster rider matching.</p>
          <div className="row gap8"><button className="btn sm" onClick={askConsent}>Share location</button><button className="btn sm ghost" onClick={() => set({ locAsked: true })}>Not now</button></div>
        </div>
      )}

      <Banners items={hero} cls="hero-b" />

      {activeList.map((o) => (
        <Link key={o.id} to={`/track/${o.id}`} className="active-order">
          <div className="row between"><b>{o.categoryName}{o.leg === 'return' ? ' · Return trip' : ''}</b><span className="pulse">● {STATUS[o.status]?.[lang === 'sw' ? 'sw' : 'label'] || o.status}</span></div>
          <div className="small">{o.shop?.name ? `${o.shop.name} · ` : ''}#{o.id} · {money(o.total)} · Tap to track live</div>
        </Link>
      ))}

      {user && <Favs />}

      <div className="quick">
        <Link to="/order/multi"><span aria-hidden="true">🗺️</span>Many errands, one trip</Link>
        <Link to="/order/pickdrop"><span aria-hidden="true">🔁</span>Pick up &amp; drop</Link>
        <Link to="/order/fastfood"><span aria-hidden="true">🍔</span>Fast food</Link>
      </div>

      <div className="section-h"><h2>{t('allErrands')}</h2></div>
      {!cats && !catalog.error && <div className="grid"><Skeleton h={88} n={8} r={14} /></div>}
      <ErrorBox error={catalog.error} />
      <div className="grid">
        {(cats || []).map((c, i) => (
          <Link key={c.id} to={`/order/${c.id}`} className={'tile pop ' + (i === feat ? 'featured' : '')} style={{ '--h': (i * 47) % 360, '--i': i }}>
            <span className="em" aria-hidden="true">{c.emoji}</span><span className="lbl">{catName(c)}</span>
          </Link>
        ))}
      </div>

      <Banners items={mid} cls="mid-b" />
      <ProductRail title="🔥 Top products" items={topProducts.data} more="/products?sort=top" />
      <ProductRail title="✨ New arrivals" items={newProducts.data} badge="NEW" more="/products?sort=new" />

      {(live.data?.items || []).length > 0 && (
        <>
          <div className="section-h"><h2>🔴 {t('liveNow')}</h2><Link to="/live">{t('seeAll')}</Link></div>
          <div className="hscroll">
            {live.data.items.map((s, i) => (
              <Link key={s.id} to={`/live/${s.id}`} className="live-card" style={{ background: `linear-gradient(135deg,hsl(${(i * 70 + 150) % 360} 55% 32%),hsl(${(i * 70 + 210) % 360} 60% 22%))` }}>
                <span className="live-tag">● LIVE · {s.viewersNow}</span><span style={{ fontSize: 34 }} aria-hidden="true">🎥</span><b>{s.provider.name}</b>
              </Link>
            ))}
          </div>
        </>
      )}

      <div className="section-h"><h2>🏆 {t('topRated')}</h2><Link to="/explore?sort=rating">{t('seeAll')}</Link></div>
      {top.loading && !top.data && <Skeleton h={210} />}
      <ErrorBox error={top.error} onRetry={top.reload} />
      <ShopRail items={top.data || []} ranked />
      {top.data?.length === 0 && <p className="muted small">No providers yet. Check back soon.</p>}

      {newOnes.length > 0 && (
        <>
          <div className="section-h"><h2>✨ {t('newOnApp')}</h2><Link to="/explore?sort=new">{t('seeAll')}</Link></div>
          <ShopRail items={newOnes} />
        </>
      )}

      <Points items={stations.data || []} loading={stations.loading && !stations.data} pos={pos} />

      <div className="card note">
        <b>💼 {t('becomePartner')}</b>
        <p className="small">Run a shop, laundry, service business, or have a bike or truck? Earn with Shughuli as a provider or rider.</p>
        <Link className="btn full" to="/partner">Apply as a provider or rider</Link>
        <Link className="linkbtn" to="/how-it-works">{t('howItWorks')} →</Link>
      </div>
    </div>
  )
}
