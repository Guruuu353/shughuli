import React, { useState } from 'react'
import { api } from '../../api/client'
import { useApi } from '../../api/hooks'
import MapView from '../../components/MapView'
import { Card, Empty, ErrorBox, Field, Loading, Page, Switch, useAct } from '../ui'

const NAKURU = { lat: -0.3031, lng: 36.08 }
const blank = { name: '', address: '', hours: 'Mon–Sat 8am–7pm', pin: null }

export default function Points() {
  const { data, error, loading, reload } = useApi('/admin/points')
  const act = useAct()
  const [shop, setShop] = useState('')
  const [f, setF] = useState(blank)
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const addShop = async () => { if (shop && await act(() => api.post('/admin/points', { providerId: shop }), 'Point added')) { setShop(''); reload() } }
  const addNew = async () => {
    if (await act(() => api.post('/admin/points', { name: f.name.trim(), address: f.address || null, hours: f.hours || null, lat: f.pin.lat, lng: f.pin.lng, services: ['Parcels', 'Laundry'] }), 'Point added')) { setF(blank); reload() }
  }
  const toggle = async (p) => { if (await act(() => api.patch('/admin/points/' + p.id, { active: !p.active }), p.active ? 'Point hidden' : 'Point is live')) reload() }
  const items = data?.items || []
  return (
    <Page title="Shughuli Points" sub="Counters where customers leave or collect parcels and laundry">
      {loading && !data ? <Loading /> : error && !data ? <ErrorBox error={error} onRetry={reload} /> : <>
        <Card title="Add an approved shop as a Point">
          <div className="a-row a-wrap">
            <select value={shop} onChange={(e) => setShop(e.target.value)} aria-label="Shop" style={{ flex: 1, minWidth: 200 }}><option value="">Choose a shop…</option>{data.candidates.map((c) => <option key={c.id} value={c.id}>{c.name}{c.address ? ` · ${c.address}` : ''}</option>)}</select>
            <button type="button" className="a-btn" disabled={!shop} onClick={addShop}>Add as Point</button>
          </div>
          {!data.candidates.length && <p className="mut sm">No approved shops with a location are waiting.</p>}
        </Card>
        <Card title="Or add another counter">
          <p className="mut sm">Tap the map where it is, then fill in the name.</p>
          <MapView height={240} center={f.pin || NAKURU} fitKey="new-point" pin={f.pin} onPinMove={(lat, lng) => setF((s) => ({ ...s, pin: { lat, lng } }))} onMapClick={(lat, lng) => setF((s) => ({ ...s, pin: { lat, lng } }))} />
          <div className="a-form">
            <Field label="Name"><input value={f.name} onChange={set('name')} maxLength={120} /></Field>
            <Field label="Hours"><input value={f.hours} onChange={set('hours')} maxLength={80} /></Field>
            <Field label="Address" className="full"><input value={f.address} onChange={set('address')} maxLength={200} /></Field>
          </div>
          <button type="button" className="a-btn" disabled={f.name.trim().length < 2 || !f.pin} onClick={addNew}>Add Point</button>
        </Card>
        {!items.length ? <Card><Empty icon="📮" title="No Points yet">Add your first one above.</Empty></Card> :
          <div className="a-grid a-g3">{items.map((p) => (
            <Card key={p.id}><div className="a-row a-between"><b>{p.name}</b><Switch on={p.active} onChange={() => toggle(p)} label={`Active: ${p.name}`} /></div><div className="sm mut">{[p.address, p.hours].filter(Boolean).join(' · ')}</div></Card>
          ))}</div>}
      </>}
    </Page>
  )
}
