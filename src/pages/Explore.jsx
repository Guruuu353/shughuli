import React, { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useStore } from '../lib/store'
import { useApi } from '../api/hooks'
import { api } from '../api/client'
import { useDebounced } from '../lib/hooks'
import { useAuth } from '../auth/AuthProvider'
import { money } from '../lib/geo'
import { Avatar, BannerCard, Empty, ErrorBox, ProviderCard, Skeleton } from '../components/ui'
import MapPanel from '../components/MapPanel'
import Marquee from '../components/Marquee'
import { useMyOrders } from '../lib/useOrders'
import { useRoute } from '../lib/route'
import { suggest, PLACE_ERRAND } from '../lib/suggest'

export default function Explore({ askConsent }) {
  const { t, here, catalog, catName, cat: catOf, gps, locate, toast } = useStore()
  const { user } = useAuth()
  const nav = useNavigate()
  const [sp, setSp] = useSearchParams()
  const cat = sp.get('cat') || ''
  const sort = sp.get('sort') || 'near'
  const areaF = sp.get('area') || ''
  const [q, setQ] = useState(sp.get('q') || '')
  const [view, setView] = useState('list')
  const [verified, setVerified] = useState(false)
  const [openOnly, setOpenOnly] = useState(false)
  const dq = useDebounced(q.trim(), 350)
  useEffect(() => { setQ(sp.get('q') || '') }, [sp.get('q')]) // eslint-disable-line
  const upd = (k, v) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); setSp(n, { replace: true }) }

  const list = useApi('/providers', { cat, area: areaF, q: dq, sort, limit: 50, lat: here.lat, lng: here.lng }, { deps: [here.lat, here.lng] })
  const search = useApi('/search', { q: dq }, { skip: dq.length < 2, deps: [dq] })
  const banners = useApi('/banners', { placement: 'explore', cat })
  const places = useApi('/places/search', { q: dq, providers: '0', limit: 6 }, { skip: dq.length < 2, deps: [dq] })
  const fuel = useApi('/places/search', { kind: 'fuel', providers: '0', limit: 60 })
  const food = useApi('/places/search', { kind: 'food', providers: '0', limit: 60 })
  const ideas = useMemo(() => suggest(q, catalog.categories), [q, catalog.categories])
  const placeLayer = (key, label, emoji, data) => ({ key, label, emoji, markers: (data?.items || []).filter((p) => p.lat != null).map((p) => ({ id: p.id, lat: p.lat, lng: p.lng, emoji, label: p.name, info: { title: p.name, sub: p.areaName, lines: p.approximate ? ['Pin is approximate'] : [], to: `/order/${PLACE_ERRAND[key]}?place=${p.id}`, toLabel: 'Send a rider here' } })) })
  const current = catOf(cat)
  const rows = useMemo(() => (list.data || []).filter((p) => (!verified || p.verified) && (!openOnly || p.acceptingOrders)), [list.data, verified, openOnly])
  const pins = rows.filter((p) => p.lat != null && p.lng != null)
  const stations = useApi('/stations')
  const addrs = useApi('/me/addresses', undefined, { skip: !user })
  const orders = useMyOrders('active')
  const ao = (orders.data || []).find((o) => o.pickup?.lat != null && o.dropoff?.lat != null && !['delivered', 'cancelled', 'pending_payment'].includes(o.status))
  const rt = useRoute(view === 'map' && ao ? ao.pickup : null, ao?.dropoff, ao?.mode || 'boda')
  const layers = useMemo(() => [
    { key: 'shops', label: 'Shops', emoji: '🏪', markers: pins.map((p) => ({ id: p.id, lat: p.lat, lng: p.lng, emoji: catOf(p.categories?.[0])?.emoji || '🏪', label: p.businessName, info: { title: p.businessName, sub: `${Number(p.rating || 0).toFixed(1)}★ · ${p.ratingCount || 0} reviews${p.distanceKm != null ? ` · ${Number(p.distanceKm).toFixed(1)} km` : ''}`, lines: [p.address, p.acceptingOrders ? 'Open for orders' : 'Closed now'].filter(Boolean), to: `/p/${p.id}`, toLabel: 'View shop' } })) },
    { key: 'stations', label: 'Shughuli Points', emoji: '📮', markers: (stations.data || []).map((s) => ({ id: 'st' + s.id, lat: s.lat, lng: s.lng, emoji: '📮', label: s.name, info: { title: s.name, sub: 'Shughuli Point', lines: [s.address, s.hours].filter(Boolean), to: `/order/parcels?station=${s.id}`, toLabel: 'Send a parcel from here' } })) },
    placeLayer('fuel', 'Petrol stations', '⛽', fuel.data),
    placeLayer('food', 'Fast food', '🍔', food.data),
    ...(user ? [{ key: 'addrs', label: 'My addresses', emoji: '🏠', markers: (addrs.data || []).map((a) => ({ id: 'ad' + a.id, lat: a.lat, lng: a.lng, emoji: a.kind === 'work' ? '💼' : '🏠', label: a.label, info: { title: a.label, sub: [a.building, a.unit && `Unit ${a.unit}`, a.floor && `Floor ${a.floor}`].filter(Boolean).join(' · '), lines: [a.landmark, a.notes].filter(Boolean), to: '/me/addresses', toLabel: 'Manage addresses' } })) }] : []),
    ...(ao ? [{ key: 'order', label: 'Active order route', emoji: '🛣️', markers: [], routes: rt.points ? [{ id: 'ao', points: rt.points, color: '#0B6B4B' }] : [] }] : []),
  ], [pins.map((p) => p.id).join(), stations.data, addrs.data, fuel.data, food.data, ao?.id, rt.points, user?.id]) // eslint-disable-line

  const useMyLoc = async () => {
    try { await locate(); askConsent?.() } catch (e) { toast(e.message, 'err') }
  }

  return (
    <div className="page">
      <h1 className="h1">{current ? `${current.emoji} ${catName(current)}` : t('explore')}</h1>
      <div className="search"><span aria-hidden="true">🔎</span><input value={q} onChange={(e) => { setQ(e.target.value); upd('q', e.target.value) }} placeholder={t('search')} aria-label="Search" /></div>

      {(ideas.length > 0 || (places.data?.items || []).length > 0) && (
        <div className="suggests" aria-label="Suggestions">
          {ideas.map((c) => <Link key={c.id} className="suggest" to={`/order/${c.id}`}><span>{c.emoji}</span><span className="grow"><b>{catName(c)}</b><small>Book this errand</small></span><span aria-hidden>›</span></Link>)}
          {dq.length >= 2 && (places.data?.items || []).filter((p) => p.source === 'place').slice(0, 4).map((p) => <Link key={p.id} className="suggest" to={`/order/${PLACE_ERRAND[p.kind] || 'anything'}?place=${p.id}`}><span>📍</span><span className="grow"><b>{p.name}</b><small>{p.areaName || p.kind} · send a rider</small></span><span aria-hidden>›</span></Link>)}
        </div>
      )}

      <Marquee label="Services">
        <button className={'chip ' + (!cat ? 'on' : '')} onClick={() => upd('cat', '')}>All</button>
        {(catalog.categories || []).map((c) => <button key={c.id} className={'chip ' + (cat === c.id ? 'on' : '')} onClick={() => upd('cat', c.id)}>{c.emoji} {catName(c).split(' ')[0]}</button>)}
      </Marquee>

      {current && (
        <div className="card note"><p>Order {catName(current).toLowerCase()} from a shop below or type your own place.</p>
          <button className="btn full" onClick={() => nav(`/order/${current.id}`)}>{t('book')} →</button></div>
      )}

      <div className="row between toolbar">
        <div className="seg" role="group" aria-label="Sort">
          {[['near', 'nearest'], ['rating', 'rating'], ['new', 'newest']].map(([k, l]) => <button key={k} className={sort === k ? 'on' : ''} onClick={() => upd('sort', k === 'near' ? '' : k)}>{t(l)}</button>)}
        </div>
        <div className="seg" role="group" aria-label="View">
          <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>{t('list')}</button>
          <button className={view === 'map' ? 'on' : ''} onClick={() => setView('map')}>{t('map')}</button>
        </div>
      </div>
      <div className="row gap10 toolbar">
        <select value={areaF} onChange={(e) => upd('area', e.target.value)} aria-label="Area" style={{ width: 'auto' }}>
          <option value="">All areas</option>{(catalog.areas || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <label className="check small"><input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} /> {t('verified')}</label>
        <label className="check small"><input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} /> Open now</label>
        {!gps && <button className="linkbtn" onClick={useMyLoc}>📡 Use my location</button>}
      </div>

      {dq.length >= 2 && (search.data?.items || []).length > 0 && (
        <>
          <div className="section-h"><h2>Items matching “{dq}”</h2></div>
          <div className="stack">
            {search.data.items.slice(0, 6).map((i) => (
              <Link key={i.id} to={`/p/${i.providerId}`} className="card row between">
                <div><b>{i.name}</b><div className="small muted">{i.unit} · {i.providerName}</div></div><b className="green">{i.price != null ? money(i.price) : 'ask'}</b>
              </Link>
            ))}
          </div>
        </>
      )}

      <ErrorBox error={list.error} onRetry={list.reload} />
      {list.loading && !list.data && <Skeleton h={110} n={4} />}
      {!list.loading && !list.error && rows.length === 0 && (
        <Empty emoji="🔍" text="No providers match yet. Try another category or post this as a custom errand.">
          <button className="btn" onClick={() => nav('/order/anything')}>✨ Post a custom errand</button>
        </Empty>
      )}
      {view === 'map' && <MapPanel height={380} center={here} fitKey={cat + dq + sort + pins.length + (ao ? 'o' : '') + here.lat + ',' + here.lng} layers={layers} />}
      <div className="stack cols" style={{ marginTop: 12 }}>{rows.map((p) => <ProviderCard key={p.id} p={p} cat={cat} />)}</div>
      {(banners.data?.items || [])[0] && <BannerCard b={banners.data.items[0]} onClick={(b) => api.post(`/banners/${b.id}/click`).catch(() => {})} />}
    </div>
  )
}
