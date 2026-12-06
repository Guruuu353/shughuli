import React, { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import { useApi } from '../api/hooks'
import { api } from '../api/client'
import { Empty, ErrorBox, Skeleton } from '../components/ui'
import MapView from '../components/MapView'
import PlaceSheet from '../components/PlaceSheet'

const ICON = { home: '🏠', work: '💼', other: '📍' }

// Saved addresses: every saved house on one map, edit / delete / default, add with the place -> pin -> details picker.
export default function Addresses() {
  const nav = useNavigate()
  const { catalog, here, toast } = useStore()
  const { data, loading, error, reload } = useApi('/me/addresses')
  const [edit, setEdit] = useState(null) // null | 'new' | address
  const [sel, setSel] = useState(null)
  const area = (id) => catalog.areas?.find((a) => a.id === id)?.name || ''
  const markers = useMemo(() => (data || []).map((a) => ({ id: a.id, lat: a.lat, lng: a.lng, emoji: ICON[a.kind] || '🏠', label: a.label, cls: sel === a.id ? 'runner' : '' })), [data, sel])
  const save = async (v) => {
    const body = { label: v.label, areaId: v.areaId || null, lat: v.lat, lng: v.lng, landmark: v.landmark || null, building: v.building || null, unit: v.unit || null, floor: v.floor || null, notes: v.notes || null, kind: v.kind, contactPhone: v.contactPhone || null, placeId: v.placeId || null, isDefault: v.isDefault || undefined }
    try {
      if (edit && edit !== 'new') await api.patch(`/me/addresses/${edit.id}`, body); else await api.post('/me/addresses', body)
      setEdit(null); reload(); toast('Address saved', 'ok')
    } catch (e) { toast(e.message + (e.fields ? ' ' + Object.values(e.fields).join(' ') : ''), 'err') }
  }
  const del = async (a) => { if (!window.confirm(`Delete “${a.label}”?`)) return; try { await api.del(`/me/addresses/${a.id}`); reload() } catch (e) { toast(e.message, 'err') } }
  const def = async (a) => { try { await api.patch(`/me/addresses/${a.id}`, { isDefault: true }); reload() } catch (e) { toast(e.message, 'err') } }
  return (
    <div className="page wide">
      <button className="back" onClick={() => nav('/me')}>← Me</button>
      <h1 className="h1">📍 Saved addresses</h1>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data && <Skeleton h={64} n={2} />}
      {(data || []).length > 0 && <MapView height={230} center={here} fitKey={'a' + (data || []).length} markers={markers} onPick={(m) => setSel(m.id)} />}
      {data?.length === 0 && <Empty emoji="📍" text="No saved addresses yet. Add Home or Work to order faster." />}
      <div className="stack cols">{(data || []).map((a) => (
        <div key={a.id} className={'card ' + (sel === a.id ? 'selected' : '')} onClick={() => setSel(a.id)}>
          <div className="row between"><b>{ICON[a.kind] || '🏠'} {a.label} {a.isDefault && <span className="chip sm on">Default</span>}</b><span className="muted small">{area(a.areaId)}</span></div>
          {(a.building || a.unit || a.floor) && <div className="small">{[a.building, a.unit && `Unit ${a.unit}`, a.floor && `Floor ${a.floor}`].filter(Boolean).join(' · ')}</div>}
          {a.landmark && <div className="small muted">{a.landmark}</div>}
          {a.notes && <div className="small muted">📝 {a.notes}</div>}
          {a.contactPhone && <div className="small muted">📞 {a.contactPhone}</div>}
          <div className="row gap8" style={{ marginTop: 8 }}>
            <button className="btn sm ghost" onClick={(e) => { e.stopPropagation(); setEdit(a) }}>Edit</button>
            {!a.isDefault && <button className="btn sm ghost" onClick={(e) => { e.stopPropagation(); def(a) }}>Make default</button>}
            <button className="btn sm ghost" onClick={(e) => { e.stopPropagation(); del(a) }}>Delete</button>
          </div>
        </div>))}</div>
      <button className="btn full" onClick={() => setEdit('new')}>＋ Add address</button>
      {edit && <PlaceSheet asAddress title={edit === 'new' ? 'New address' : 'Edit address'} initial={edit === 'new' ? undefined : { ...edit, name: edit.label, key: 'addr:' + edit.id }} onClose={() => setEdit(null)} onDone={save} />}
    </div>
  )
}
