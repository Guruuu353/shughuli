import React, { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import { useAuth } from '../auth/AuthProvider'
import { useApi } from '../api/hooks'
import { api } from '../api/client'
import { useMyOrders } from '../lib/useOrders'
import { STATUS, isOpen } from '../lib/copy'
import { money } from '../lib/geo'
import { Avatar, BannerCard, ErrorBox, ProviderCard, Skeleton } from '../components/ui'
import MapView from '../components/MapView'

function ProductRail({ title, items, badge }) {
  if (!items?.length) return null
  return (
    <>
      <div className="section-h"><h2>{title}</h2></div>
      <div className="hscroll">
        {items.map((p) => (
          <Link key={p.id} to={p.categoryId ? `/order/${p.categoryId}?provider=${p.providerId}` : `/p/${p.providerId}`} className="card prod">
            <div className="prod-img" style={p.imageUrl ? { backgroundImage: `url(${p.imageUrl})` } : undefined} aria-hidden="true">{!p.imageUrl && '🛍️'}{badge && <span className="prod-badge">{badge}</span>}</div>
            <b className="prod-name">{p.name}</b>
            <span className="muted small">{p.providerName}</span>
            <span className="prod-price">{money(p.price)}{p.unit ? <small> / {p.unit}</small> : null}</span>
          </Link>
        ))}
      </div>
    </>
  )
}

function Banners({ items, cls }) {
  const seen = useRef(new Set())
  useEffect(() => { items.forEach((b) => { if (!seen.current.has(b.id)) { seen.current.add(b.id); api.post(`/banners/${b.id}/impression`).catch(() => {}) } }) }, [items])
  if (!items.length) return null
  return <div className={'hscroll banners ' + cls}>{items.map((b) => <BannerCard key={b.id} b={b} onClick={() => api.post(`/banners/${b.id}/click`).catch(() => {})} />)}</div>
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
        {list.map((p) => <Link key={p.id} to={`/p/${p.id}`} className="favchip"><Avatar src={p.logoUrl} size={36} emoji="★" /><div><b>{p.businessName}</b><small>View & order →</small></div></Link>)}
      </div>
    </>
  )
}

export default function Home({ onPickLoc, askConsent }) {
  const { t, here, area, gps, catalog, catName, lang, prefs, set } = useStore()
  const { user, notifs } = useAuth()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const pos = { lat: here.lat, lng: here.lng }
  const cats = catalog.categories
  const banners = useApi('/banners', { placement: 'home' })
  const top = useApi('/providers', { sort: 'rating', limit: 6, ...pos }, { deps: [here.lat, here.lng] })
  const fresh = useApi('/providers', { sort: 'new', limit: 4, ...pos }, { deps: [here.lat, here.lng] })
  const topProducts = useApi('/products', { sort: 'top', limit: 10 })
  const newProducts = useApi('/products', { sort: 'new', limit: 10 })
  const live = useApi('/live')
  const stations = useApi('/stations')
  const orders = useMyOrders('active')
  const activeList = (orders.data || []).filter(isOpen)
  const hero = (banners.data?.items || []).filter((b) => b.placement === 'home_hero')
  const mid = (banners.data?.items || []).filter((b) => b.placement !== 'home_hero')
  const showNudge = user && !user.locationConsent && !prefs.locAsked

  return (
    <div className="page">
      <div className="hero">
        <div className="row between">
          <button className="loc" onClick={onPickLoc}>📍 {gps ? 'My location' : area.name} ▾</button>
          {user ? <Link to="/notifications" className="loc bell" aria-label={`Notifications, ${notifs.unread} unread`}>🔔{notifs.unread > 0 && <b className="count">{notifs.unread}</b>}</Link>
            : <Link to="/login" className="loc">{t('signIn')}</Link>}
        </div>
        <h1>{t('hello')}{user ? `, ${user.name.split(' ')[0]}` : ''} 👋</h1>
        <p>{t('whatNeed')}</p>
        <form onSubmit={(e) => { e.preventDefault(); nav(`/explore?q=${encodeURIComponent(q)}`) }} className="search" role="search">
          <span aria-hidden="true">🔎</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} aria-label="Search" />
        </form>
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

      <div className="section-h"><h2>{t('allErrands')}</h2></div>
      {!cats && !catalog.error && <div className="grid"><Skeleton h={88} n={8} r={14} /></div>}
      <ErrorBox error={catalog.error} />
      <div className="grid">
        {(cats || []).map((c, i) => (
          <Link key={c.id} to={`/order/${c.id}`} className="tile" style={{ '--h': (i * 47) % 360 }}>
            <span className="em" aria-hidden="true">{c.emoji}</span><span className="lbl">{catName(c)}</span>
          </Link>
        ))}
      </div>

      <Banners items={mid} cls="mid-b" />
      <ProductRail title="🔥 Top products" items={topProducts.data} />
      <ProductRail title="✨ New arrivals" items={newProducts.data} badge="NEW" />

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

      <div className="section-h"><h2>{t('topRated')}</h2><Link to="/explore?sort=rating">{t('seeAll')}</Link></div>
      {top.loading && !top.data && <Skeleton h={110} n={3} />}
      <ErrorBox error={top.error} onRetry={top.reload} />
      <div className="stack cols">{(top.data || []).map((p) => <ProviderCard key={p.id} p={p} />)}</div>
      {top.data?.length === 0 && <p className="muted small">No providers yet. Check back soon.</p>}

      {(fresh.data || []).length > 0 && (
        <>
          <div className="section-h"><h2>✨ {t('newOnApp')}</h2><Link to="/explore?sort=new">{t('seeAll')}</Link></div>
          <div className="stack cols">{fresh.data.map((p) => <ProviderCard key={p.id} p={p} />)}</div>
        </>
      )}

      <div className="section-h"><h2>{t('stations')}</h2><Link to="/stations">{t('seeAll')}</Link></div>
      {(stations.data || []).length > 0 && (
        <MapView height={200} center={pos} zoom={12} fitKey={'h' + stations.data.length} markers={stations.data.map((s) => ({ lat: s.lat, lng: s.lng, emoji: '🏪', label: s.name }))} />
      )}
      {stations.loading && !stations.data && <Skeleton h={200} />}

      <div className="card note">
        <b>💼 {t('becomePartner')}</b>
        <p className="small">Run a shop, laundry, service business, or have a bike or truck? Earn with Shughuli as a provider or rider.</p>
        <Link className="btn full" to="/partner">Apply as a provider or rider</Link>
        <Link className="linkbtn" to="/page/how-to-use">{t('howItWorks')} →</Link>
      </div>
    </div>
  )
}
