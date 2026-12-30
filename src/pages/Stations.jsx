import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useApi } from '../api/hooks'
import { useStore } from '../lib/store'
import { haversine } from '../lib/geo'
import { Empty, ErrorBox, Skeleton } from '../components/ui'
import MapView from '../components/MapView'
import SmartImg from '../components/SmartImg'

// Until official Points are added, list the verified shops close by so there is always somewhere to start.
function NearShops({ here }) {
  const { data, loading } = useApi('/providers', { sort: 'near', limit: 20, lat: here.lat, lng: here.lng }, { deps: [here.lat, here.lng] })
  const shops = (data || []).filter((p) => ['shop', 'laundry'].includes(p.type))
  if (loading && !data) return <Skeleton h={90} n={3} />
  return (
    <>
      <p className="card note small">No official Points have been added near you yet. These shops are close by; you can order from them or ask a rider to meet you there.</p>
      {!shops.length && <Empty emoji="🏪" text="No shops near you yet." />}
      <div className="stack">{shops.map((p) => (
        <Link key={p.id} to={`/p/${p.id}`} className="card row gap10">
          <SmartImg src={p.logoUrl} emoji="🏪" className="item-img" />
          <span className="grow"><b>{p.businessName} {p.verified && '✔'}</b><span className="small muted" style={{ display: 'block' }}>{[p.address, p.distanceKm != null && `${Number(p.distanceKm).toFixed(1)} km`].filter(Boolean).join(' · ')}</span></span>
          <span aria-hidden="true">›</span>
        </Link>
      ))}</div>
    </>
  )
}

export default function Stations() {
  const { here, catalog } = useStore()
  const nav = useNavigate()
  const [sel, setSel] = useState(null)
  const { data, loading, error, reload } = useApi('/stations')
  const areaName = (id) => catalog.areas?.find((a) => a.id === id)?.name || ''
  const list = (data || []).map((s) => ({ s, km: haversine(here, s) })).sort((a, b) => a.km - b.km)
  return (
    <div className="page">
      <button className="back" onClick={() => nav(-1)}>← Back</button>
      <h1 className="h1">🏪 Shughuli Points</h1>
      <p className="muted">Partner shops where you can drop or collect parcels and laundry, or meet your runner.</p>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data && <Skeleton h={280} />}
      {list.length > 0 && <MapView height={280} center={here} fitKey={'st' + list.length} markers={list.map(({ s }) => ({ id: s.id, lat: s.lat, lng: s.lng, emoji: '🏪', label: s.name }))} onPick={(m) => setSel(m.id)} />}
      {data && list.length === 0 && <NearShops here={here} />}
      <div className="stack" style={{ marginTop: 12 }}>
        {list.map(({ s, km }) => (
          <div key={s.id} className={'card ' + (sel === s.id ? 'selected' : '')} onClick={() => setSel(s.id)}>
            <div className="row between"><b>🏪 {s.name}</b><span className="muted small">{km.toFixed(1)} km</span></div>
            <div className="small muted">{[areaName(s.areaId), s.address].filter(Boolean).join(' · ')}</div>
            <div className="small muted">{s.hours}</div>
            <div className="chips">{(s.services || []).map((x) => <span key={x} className="chip sm">{x}</span>)}</div>
            {sel === s.id && <button className="btn sm" style={{ marginTop: 10 }} onClick={(e) => { e.stopPropagation(); nav(`/order/parcels?station=${s.id}`) }}>Send a parcel from here</button>}
          </div>
        ))}
      </div>
      <div className="card note">
        <b>Own a shop or yard?</b>
        <p className="small">Become a Shughuli Point and earn on every parcel handled at your counter.</p>
        <Link className="btn ghost full" to="/partner">Apply to partner</Link>
      </div>
    </div>
  )
}
