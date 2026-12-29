import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../api/client'
import { useApi, useSocketEvent } from '../../api/hooks'
import MapPanel from '../maps'
import { Card, ErrorBox, Loading, Page, Status, Tabs, KV, ago, dt, kes, human } from '../ui'

const km = (a, b) => { const R = 6371, r = (x) => (x * Math.PI) / 180, dLa = r(b.lat - a.lat), dLn = r(b.lng - a.lng); const h = Math.sin(dLa / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)) }

export default function LiveMap() {
  const { data, error, loading, reload } = useApi('/admin/live-map')
  const areas = useApi('/areas')
  const [pos, setPos] = useState({})            // riderId -> latest socket position
  const [layers, setLayers] = useState({ users: true, riders: true, orders: true })
  const [area, setArea] = useState('')
  const [sel, setSel] = useState(null)
  const [tab, setTab] = useState('riders')
  const [fit, setFit] = useState(0)
  const t = useRef(null)
  const wrapRef = useRef(null)
  const [full, setFull] = useState(false), [list, setList] = useState(false), [hint, setHint] = useState('')
  const flash = (m) => { setHint(m); setTimeout(() => setHint(''), 5000) }
  const exitFull = () => { setFull(false); try { screen.orientation?.unlock?.() } catch { /* not supported */ } if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}) }
  const goFull = async () => { setFull(true); try { await wrapRef.current?.requestFullscreen?.() } catch { /* the fixed overlay still fills the screen */ } }
  const rotate = async () => {
    try {
      if (!document.fullscreenElement) await wrapRef.current?.requestFullscreen?.()
      setFull(true)
      await screen.orientation.lock(screen.orientation.type.startsWith('portrait') ? 'landscape' : 'portrait')
    } catch { flash('This device will not rotate from a button. Turn it sideways and the map follows.') }
  }
  useEffect(() => {
    if (!full) return
    const key = (e) => e.key === 'Escape' && exitFull()
    const change = () => { if (!document.fullscreenElement) exitFull() }
    document.addEventListener('keydown', key); document.addEventListener('fullscreenchange', change)
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('fullscreenchange', change) }
  }, [full])
  const soon = useCallback(() => { clearTimeout(t.current); t.current = setTimeout(reload, 1200) }, [reload])
  useEffect(() => { const i = setInterval(reload, 30000); return () => { clearInterval(i); clearTimeout(t.current) } }, [reload])
  useSocketEvent('rider:pos', (p) => setPos((s) => ({ ...s, [p.riderId]: p })))
  useSocketEvent('order:update', soon)
  useSocketEvent('rider:online', soon)
  useEffect(() => { if (data) setFit((f) => (f === 0 ? 1 : f)) }, [!!data]) // eslint-disable-line react-hooks/exhaustive-deps

  const center = areas.data?.find((a) => a.id === area)
  const inArea = (p) => !center || (p.lat != null && km(center, p) <= 3.5)
  const users = useMemo(() => (data?.users || []).filter(inArea), [data, center]) // eslint-disable-line react-hooks/exhaustive-deps
  const riders = useMemo(() => (data?.riders || []).map((r) => (pos[r.id] ? { ...r, ...pos[r.id], lat: pos[r.id].lat, lng: pos[r.id].lng } : r)).filter(inArea), [data, pos, center]) // eslint-disable-line react-hooks/exhaustive-deps
  const orders = useMemo(() => (data?.orders || []).filter((o) => !center || inArea(o.pickup) || inArea(o.dropoff)), [data, center]) // eslint-disable-line react-hooks/exhaustive-deps
  const riderById = useMemo(() => Object.fromEntries((data?.riders || []).map((r) => [r.id, r])), [data])

  const markers = useMemo(() => {
    const m = []
    if (layers.users) users.forEach((u) => m.push({ id: 'u:' + u.id, lat: u.lat, lng: u.lng, emoji: '👤', label: `${u.name} · ${ago(u.at)}`, sel: sel === 'u:' + u.id }))
    if (layers.riders) riders.forEach((r) => m.push({ id: 'r:' + r.id, lat: r.lat, lng: r.lng, emoji: r.type === 'mover' ? '🚚' : '🏍️', cls: 'rider', label: `${r.name}${r.orderId ? ' · on ' + r.orderId : ' · idle'}`, sel: sel === 'r:' + r.id }))
    if (layers.orders) orders.forEach((o) => { m.push({ id: 'op:' + o.id, lat: o.pickup?.lat, lng: o.pickup?.lng, emoji: '📦', cls: 'order', label: `${o.id} pickup`, sel: sel === 'o:' + o.id }); m.push({ id: 'od:' + o.id, lat: o.dropoff?.lat, lng: o.dropoff?.lng, emoji: '🏠', cls: 'drop', label: `${o.id} drop-off`, sel: sel === 'o:' + o.id }) })
    return m
  }, [users, riders, orders, layers, sel])
  const lines = useMemo(() => (layers.orders ? orders.filter((o) => o.pickup?.lat && o.dropoff?.lat).map((o) => [o.pickup, o.dropoff]) : []), [orders, layers.orders])
  const onPick = useCallback((m) => { const [k, id] = [m.id.split(':')[0], m.id.split(':')[1]]; const key = k === 'op' || k === 'od' ? 'o:' + id : m.id; setSel(key); setTab(key[0] === 'u' ? 'users' : key[0] === 'r' ? 'riders' : 'orders') }, [])
  const focus = useMemo(() => {
    if (!sel) return null
    const [k, id] = [sel[0], sel.slice(2)]
    const x = k === 'u' ? users.find((u) => u.id === id) : k === 'r' ? riders.find((r) => r.id === id) : orders.find((o) => o.id === id)?.pickup
    return x?.lat != null ? { lat: x.lat, lng: x.lng, k: sel } : null
  }, [sel]) // eslint-disable-line react-hooks/exhaustive-deps

  const selObj = sel && (sel[0] === 'u' ? users.find((u) => u.id === sel.slice(2)) : sel[0] === 'r' ? riders.find((r) => r.id === sel.slice(2)) : orders.find((o) => o.id === sel.slice(2)))
  const toggle = (k) => setLayers((l) => ({ ...l, [k]: !l[k] }))
  return (
    <Page title="Live map" sub="Consented users, online riders and active orders in real time"
      actions={<><select value={area} onChange={(e) => { setArea(e.target.value); setFit((f) => f + 1) }} aria-label="Area" style={{ width: 'auto' }}><option value="">All of Nakuru</option>{(areas.data || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        <button className="a-btn sec sm" onClick={() => { reload(); setFit((f) => f + 1) }}>↻ Refresh & fit</button></>}>
      <div className="a-info" role="note">🔒 Location is shown only for users who have consented to share it, and only their last position from the past 15 minutes. Riders appear only while online.</div>
      <div className="a-row a-wrap">
        {[['users', '👤 Customers', users.length], ['riders', '🏍️ Riders', riders.length], ['orders', '📦 Active orders', orders.length]].map(([k, l, n]) => (
          <label key={k} className="a-chk a-card" style={{ padding: '6px 12px' }}><input type="checkbox" checked={layers[k]} onChange={() => toggle(k)} />{l} <span className="a-badge">{n}</span></label>))}
      </div>
      {error && !data ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : (
        <div className={'a-mapwrap' + (full ? ' full' : '') + (list ? ' withlist' : '')} ref={wrapRef}>
          <div className="a-mapstage">
          <div className="a-maptools">
            <button type="button" className="a-btn sm" onClick={full ? exitFull : goFull}>{full ? '✕ Exit' : '⛶ Full screen'}</button>
            <button type="button" className="a-btn sec sm" onClick={rotate}>⟳ Rotate</button>
            {full && <button type="button" className="a-btn sec sm" aria-pressed={list} onClick={() => setList(!list)}>☰ List</button>}
          </div>
          {hint && <div className="a-maphint" role="status">{hint}</div>}
          <MapPanel markers={markers} lines={lines} onPick={onPick} fitKey={fit} focus={focus} height="100%" />
          </div>
          <Card pad={false} className="a-sidelist-card">
            <div style={{ padding: '0 8px' }}><Tabs tabs={[{ id: 'riders', label: 'Riders', count: riders.length }, { id: 'users', label: 'Users', count: users.length }, { id: 'orders', label: 'Orders', count: orders.length }]} value={tab} onChange={setTab} /></div>
            <div className="a-sidelist" style={{ maxHeight: 'calc(100dvh - 520px)', minHeight: 140 }}>
              {tab === 'riders' && riders.map((r) => <button key={r.id} className={sel === 'r:' + r.id ? 'on' : ''} onClick={() => setSel('r:' + r.id)}><span>{r.type === 'mover' ? '🚚' : '🏍️'}</span><span className="a-grow"><b className="sm">{r.name}</b><div className="xs mut">{r.orderId ? 'On order ' + r.orderId : 'Idle'} · {ago(r.at)}</div></span></button>)}
              {tab === 'users' && users.map((u) => <button key={u.id} className={sel === 'u:' + u.id ? 'on' : ''} onClick={() => setSel('u:' + u.id)}><span>👤</span><span className="a-grow"><b className="sm">{u.name}</b><div className="xs mut">{u.roles.join(', ')} · seen {ago(u.at)}</div></span></button>)}
              {tab === 'orders' && orders.map((o) => <button key={o.id} className={sel === 'o:' + o.id ? 'on' : ''} onClick={() => setSel('o:' + o.id)}><span>📦</span><span className="a-grow"><b className="sm mono">{o.id}</b> <Status s={o.status} /><div className="xs mut">{o.customerName} · {kes(o.total)}</div></span></button>)}
              {((tab === 'riders' && !riders.length) || (tab === 'users' && !users.length) || (tab === 'orders' && !orders.length)) && <div className="a-state sm">Nothing to show for this layer.</div>}
            </div>
            {selObj && (
              <div style={{ borderTop: '1px solid var(--line)', padding: 14 }} aria-live="polite">
                {sel[0] === 'u' && <><b>{selObj.name}</b><KV items={[['Roles', selObj.roles.join(', ')], ['Last location', dt(selObj.at)], ['Position', `${selObj.lat.toFixed(4)}, ${selObj.lng.toFixed(4)}`]]} /><Link className="a-btn sec sm" to={'/admin/users?id=' + selObj.id} style={{ marginTop: 8 }}>Open user</Link></>}
                {sel[0] === 'r' && <><b>{selObj.name}</b><KV items={[['Type', human(selObj.type)], ['Phone', selObj.phone], ['Order', selObj.orderId], ['Speed', selObj.speed != null ? Math.round(selObj.speed * 3.6) + ' km/h' : null], ['Updated', ago(selObj.at)]]} /><Link className="a-btn sec sm" to={'/admin/providers?id=' + selObj.id} style={{ marginTop: 8 }}>Open rider</Link></>}
                {sel[0] === 'o' && <><b className="mono">{selObj.id}</b> <Status s={selObj.status} /><KV items={[['Customer', selObj.customerName], ['Total', kes(selObj.total)], ['Mode', human(selObj.mode)], ['Pickup', selObj.pickup?.name], ['Drop-off', selObj.dropoff?.name], ['Rider', riderById[selObj.riderId]?.name || (selObj.riderId ? 'Assigned (offline)' : 'Not assigned')]]} /><Link className="a-btn sec sm" to={'/admin/orders?id=' + selObj.id} style={{ marginTop: 8 }}>Open order</Link></>}
              </div>)}
          </Card>
        </div>)}
    </Page>
  )
}
