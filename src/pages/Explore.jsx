import React, { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useStore } from '../lib/store'
import { useApi } from '../api/hooks'
import { api } from '../api/client'
import { useDebounced } from '../lib/hooks'
import { useAuth } from '../auth/AuthProvider'
import { money } from '../lib/geo'
import { Avatar, BannerCard, Empty, ErrorBox, ProviderCard, Skeleton } from '../components/ui'
import MapView from '../components/MapView'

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
  const current = catOf(cat)
  const rows = useMemo(() => (list.data || []).filter((p) => (!verified || p.verified) && (!openOnly || p.acceptingOrders)), [list.data, verified, openOnly])
  const pins = rows.filter((p) => p.lat != null && p.lng != null)

  const useMyLoc = async () => {
    try { await locate(); askConsent?.() } catch (e) { toast(e.message, 'err') }
  }

  return (
    <div className="page">
      <h1 className="h1">{current ? `${current.emoji} ${catName(current)}` : t('explore')}</h1>
      <div className="search"><span aria-hidden="true">🔎</span><input value={q} onChange={(e) => { setQ(e.target.value); upd('q', e.target.value) }} placeholder={t('search')} aria-label="Search" /></div>

      <div className="hscroll chips-row" role="group" aria-label="Categories">
        <button className={'chip ' + (!cat ? 'on' : '')} onClick={() => upd('cat', '')}>All</button>
        {(catalog.categories || []).map((c) => <button key={c.id} className={'chip ' + (cat === c.id ? 'on' : '')} onClick={() => upd('cat', c.id)}>{c.emoji} {catName(c).split(' ')[0]}</button>)}
      </div>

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
      {view === 'map' && pins.length > 0 && (
        <MapView height={340} center={here} fitKey={cat + dq + sort + pins.length}
          markers={pins.map((p) => ({ id: p.id, lat: p.lat, lng: p.lng, emoji: catOf(p.categories?.[0])?.emoji || '🏪', label: `${p.businessName} · ${Number(p.rating).toFixed(1)}★` }))}
          onPick={(m) => nav(`/p/${m.id}`)} />
      )}
      <div className="stack cols" style={{ marginTop: 12 }}>{rows.map((p) => <ProviderCard key={p.id} p={p} cat={cat} />)}</div>
      {(banners.data?.items || [])[0] && <BannerCard b={banners.data.items[0]} onClick={(b) => api.post(`/banners/${b.id}/click`).catch(() => {})} />}
    </div>
  )
}
