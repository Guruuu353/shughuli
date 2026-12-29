import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import L from 'leaflet'
import { api } from '../api/client'
import { useApi, useSocketEvent } from '../api/hooks'
import { useAuth } from '../auth/AuthProvider'
import Urgency from '../components/Urgency'
import { STOP_KINDS } from '../pages/MultiOrder'
import { usePartner } from './ctx'
import { alertBeep, bearing, errMsg, fetchRoute, fmtDist, fmtEta, gmapsLink, hav, maneuverIcon, maneuverText, money, snap, speak, store, telLink, unlockAudio, useInterval, useToast, waLink } from './lib'
import { Empty, ErrorBox, Loading, Sheet, Switch, TextIn, Upload } from './ui'

const RiderCtx = createContext(null)
export const useRider = () => useContext(RiderCtx)

/* ------------- online state + GPS tracking (lives for the whole rider console) ------------- */
export function RiderProvider({ children }) {
  const toast = useToast()
  const { refresh } = useAuth()
  const me = useApi('/rider/me')
  const [online, setOnline] = useState(false)
  const [pos, setPos] = useState(null)
  const [gpsErr, setGpsErr] = useState('')
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const watch = useRef(null), last = useRef(null), prev = useRef(null), wake = useRef(null), onlineRef = useRef(false)
  onlineRef.current = online

  useEffect(() => { if (me.data) { setOnline(!!me.data.online) } }, [me.data])

  const startWatch = useCallback(() => {
    if (watch.current != null || !navigator.geolocation) return
    watch.current = navigator.geolocation.watchPosition((p) => {
      const c = p.coords
      let heading = Number.isFinite(c.heading) ? c.heading : null
      const cur = { lat: c.latitude, lng: c.longitude }
      if (heading == null && prev.current && hav(prev.current, cur) > 4) heading = bearing(prev.current, cur)
      if (!prev.current || hav(prev.current, cur) > 4) prev.current = cur
      const v = { ...cur, heading: heading ?? last.current?.heading ?? null, speed: Number.isFinite(c.speed) ? c.speed : null, accuracy: c.accuracy, ts: Date.now() }
      last.current = v; setPos(v); setGpsErr('')
    }, (e) => setGpsErr(e.code === 1 ? 'Location permission denied - allow location to receive jobs' : 'Waiting for GPS signal…'), { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 })
    try { navigator.wakeLock?.request('screen').then((w) => { wake.current = w }).catch(() => {}) } catch { /* unsupported */ }
  }, [])
  const stopWatch = useCallback(() => {
    if (watch.current != null) navigator.geolocation.clearWatch(watch.current); watch.current = null
    try { wake.current?.release() } catch { /* ignore */ } wake.current = null
  }, [])
  useEffect(() => { if (online) startWatch(); else stopWatch(); return () => {} }, [online, startWatch, stopWatch])
  useEffect(() => () => stopWatch(), [stopWatch])
  useEffect(() => { // wake lock is released when tab hidden; re-acquire
    const f = () => { if (document.visibilityState === 'visible' && onlineRef.current) try { navigator.wakeLock?.request('screen').then((w) => { wake.current = w }).catch(() => {}) } catch { /* ignore */ } }
    document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f)
  }, [])

  // ping every ~5s
  const sent = useRef(0)
  const ping = useCallback(async () => {
    const p = last.current
    if (!p || !onlineRef.current) return
    try { await api.post('/rider/ping', { lat: p.lat, lng: p.lng, heading: p.heading, speed: p.speed != null ? Math.max(0, p.speed) : undefined, accuracy: p.accuracy }); sent.current = Date.now() }
    catch (e) { if (e.status === 409 || e.status === 403) { setOnline(false); toast(errMsg(e), 'err') } }
  }, [toast])
  useInterval(ping, online ? 5000 : 0)

  const getFix = () => new Promise((res, rej) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 15000 }) : rej(new Error('no geolocation')))
  const [pickVeh, setPickVeh] = useState(false)
  const goOnline = async (grant, vehicleId) => {
    setBusy(true)
    try {
      let fix; try { fix = await getFix() } catch (e) { throw new Error(e.code === 1 ? 'Location permission denied. Enable it in your browser settings to go online.' : 'Could not get your location. Move to an open area and try again.') }
      const r = await api.post('/rider/online', { online: true, vehicleId: vehicleId || undefined, locationConsent: grant || undefined, lat: fix.coords.latitude, lng: fix.coords.longitude, accuracy: fix.coords.accuracy })
      setOnline(!!r.online); setConsent(false); me.reload(); refresh?.()
      toast('You are online - jobs will appear here')
    } catch (e) { if (e.fields?.locationConsent) setConsent(true); else toast(errMsg(e), 'err') } finally { setBusy(false) }
  }
  const goOffline = async () => {
    setBusy(true)
    try { await api.post('/rider/online', { online: false }); setOnline(false); toast('You are offline') } catch (e) { toast(errMsg(e), 'err') } finally { setBusy(false) }
  }
  const toggle = (v) => { unlockAudio(); if (v) { const d = me.data; if ((d?.vehicles || []).length > 1) setPickVeh(true); else if (d && !d.locationConsent) setConsent(true); else goOnline() } else goOffline() }
  const chooseVehicle = async (vid) => {
    setPickVeh(false)
    if (online) { try { await api.post('/rider/vehicle', { vehicleId: vid }); toast('Vehicle changed'); me.reload() } catch (e) { toast(errMsg(e), 'err') } return }
    if (me.data && !me.data.locationConsent) { setConsent(vid); return }
    goOnline(false, vid)
  }
  const v = useMemo(() => ({ me: me.data, reloadMe: me.reload, online, toggle, pos, gpsErr, busy, openVehicles: () => setPickVeh(true) }), [me.data, online, pos, gpsErr, busy]) // eslint-disable-line
  return (
    <RiderCtx.Provider value={v}>
      {children}
      {pickVeh && (
        <Sheet title={online ? 'Change vehicle' : 'Which vehicle are you using today?'} onClose={() => setPickVeh(false)}>
          <p className="muted small">You will only see jobs this vehicle can carry. Customers see its number plate.</p>
          <div className="stack" data-testid="vehicle-picker">{(me.data?.vehicles || []).map((x) => (
            <button key={x.id} className={'card row gap10' + (x.id === me.data.activeVehicleId ? ' on' : '')} style={{ textAlign: 'left' }} onClick={() => chooseVehicle(x.id)}>
              <span className="grow"><b>{x.mode}{x.plate ? ' · ' + x.plate : ''}</b><div className="muted small">{[x.makeModel, x.color, x.capacityKg ? x.capacityKg + ' kg' : ''].filter(Boolean).join(' · ') || ' '}</div></span>
              {x.id === me.data.activeVehicleId && <span className="pt-pill green">last used</span>}
            </button>))}</div>
        </Sheet>
      )}
      {consent && (
        <Sheet title="Share your location?" onClose={() => setConsent(false)}>
          <p>To go online, Shughuli needs your live location so we can send you nearby jobs and let customers follow their delivery.</p>
          <ul className="perks"><li>📍 Location is shared only while you are online</li><li>🔒 Customers only see you on their active order</li><li>You can switch off any time by going offline</li></ul>
          <button className="btn full lg" disabled={busy} onClick={() => goOnline(true, typeof consent === 'string' ? consent : undefined)}>{busy ? 'Getting location…' : 'Allow and go online'}</button>
          <button className="btn ghost full" onClick={() => setConsent(false)}>Not now</button>
        </Sheet>
      )}
    </RiderCtx.Provider>
  )
}

export function OnlineCard() {
  const { online, toggle, busy, pos, gpsErr, me, openVehicles } = useRider()
  const av = (me?.vehicles || []).find((x) => x.id === me?.activeVehicleId)
  return (
    <div className={'card pt-online' + (online ? ' on' : '')}>
      <div className="grow"><b>{online ? 'You are online' : 'You are offline'}</b>
        <div className="small">{online ? (pos ? `GPS ±${Math.round(pos.accuracy || 0)} m · sharing every 5 s` : gpsErr || 'Finding your location…') : 'Go online to receive nearby jobs'}</div>
        {(me?.vehicles || []).length > 0 && <div className="small">🏍️ {av ? `${av.mode}${av.plate ? ' · ' + av.plate : ''}` : 'Choose a vehicle'}{me.vehicles.length > 1 && <> · <button className="linkbtn" onClick={openVehicles}>Change</button></>}</div>}</div>
      <Switch on={online} onChange={toggle} disabled={busy} label="Online" />
    </div>
  )
}

/* =============================== JOBS BOARD =============================== */
export function JobsPage() {
  const toast = useToast()
  const nav = useNavigate()
  const { online, pos, me } = useRider()
  const [jobs, setJobs] = useState(null)
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState('')
  const load = useCallback(async () => {
    if (!online) return
    try { setJobs(await api.get('/rider/jobs', pos ? { lat: pos.lat, lng: pos.lng } : undefined)); setErr(null) } catch (e) { setErr(e) }
  }, [online, !!pos]) // eslint-disable-line
  useEffect(() => { if (online) load(); else setJobs(null) }, [online, !!pos]) // eslint-disable-line
  useInterval(load, online ? 20000 : 0)
  useSocketEvent('job:new', (j) => { alertBeep(); toast(`New job nearby: ${j.categoryName}`); setJobs((l) => [j, ...(l || []).filter((x) => x.orderId !== j.orderId)].sort((a, b) => !!a.locked - !!b.locked || (a.distanceKm ?? 99) - (b.distanceKm ?? 99))) })
  // as the rider moves, unlock jobs that have come into range
  const cell = pos ? `${pos.lat.toFixed(3)},${pos.lng.toFixed(3)}` : ''
  useEffect(() => { if (cell) { const t = setTimeout(load, 6000); return () => clearTimeout(t) } }, [cell]) // eslint-disable-line
  useSocketEvent('job:taken', (j) => setJobs((l) => (l ? l.filter((x) => x.orderId !== j.orderId) : l)))
  const accept = async (j) => {
    setBusy(j.orderId)
    try { await api.post(`/rider/jobs/${j.orderId}/accept`); toast('Job accepted - head to pickup'); nav('/partner/active') }
    catch (e) { toast(e.status === 409 ? e.message || 'Too late - another rider took this job' : errMsg(e), 'err'); setJobs((l) => (e.status === 409 && /already taken/i.test(e.message) ? (l || []).filter((x) => x.orderId !== j.orderId) : l)); load() } finally { setBusy('') }
  }
  return (
    <div className="page pt-page">
      <h1 className="h1">Jobs</h1>
      <OnlineCard />
      {!online ? <Empty icon="🌙" title="You are offline" text="Switch on above to see delivery jobs near you." /> : err && !jobs ? <ErrorBox error={err} onRetry={load} /> : !jobs ? <Loading text="Looking for jobs near you…" /> : !jobs.length ? <Empty icon="🔎" title="No jobs right now" text="Stay online - new jobs ring and vibrate as soon as they appear." /> : (
        <div className="pt-grid">{jobs.map((j) => (
          <div key={j.orderId} className={'card job pt-job' + (j.locked ? ' locked' : '')} data-testid="job-card">
            <div className="row between"><b>{j.categoryName}</b><span className="pt-pill amber" style={{ textTransform: 'none' }}>{j.distanceKm != null ? j.distanceKm + ' km away' : 'nearby'}</span></div>
            <Urgency order={j} />
            {j.stops && <div className="small">🗺️ {j.stops.length} stops: {j.stops.map((x) => x.name).join(' → ')}</div>}
            <div className="small">📍 <b>{j.pickup?.name || 'Pickup'}</b>{j.pickup?.landmark ? ' · ' + j.pickup.landmark : ''}</div>
            <div className="small">🏁 <b>{j.dropoff?.name || 'Drop-off'}</b>{j.dropoff?.landmark ? ' · ' + j.dropoff.landmark : ''}</div>
            <div className="row gap8 wrap small muted"><span>Trip {j.km} km</span><span>· {j.mode}</span>{j.rush && <span>· ⚡ Rush</span>}{j.cashToCollect > 0 && <span className="err">· 💵 Collect {money(j.cashToCollect)}</span>}{j.itemsBudget > 0 && <span>· Buy up to {money(j.itemsBudget)}</span>}</div>
            <div className="row between"><div><span className="muted small">You earn</span><div className="big green"><b>{money(j.earning)}</b></div></div><button className="btn" disabled={!!busy || j.locked} onClick={() => accept(j)}>{busy === j.orderId ? '…' : j.locked ? '🔒 Too far' : 'Accept job'}</button></div>
            {j.locked && <div className="small muted">Ride {j.moveKm} km closer to the pickup to unlock this job (within {j.radiusKm} km).</div>}
          </div>))}</div>
      )}
      {me && <p className="muted small center">{me.activeJobs ? `${me.activeJobs} active job(s)` : ''}</p>}
    </div>
  )
}

/* =============================== NAV MAP =============================== */
const arrowIcon = (h) => L.divIcon({ className: 'pin', iconSize: [44, 44], iconAnchor: [22, 22], html: `<div class="pt-me" style="transform:rotate(${h || 0}deg)"><svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="20" fill="#0B6B4B" opacity=".18"/><path d="M22 6 L32 34 L22 28 L12 34 Z" fill="#0B6B4B" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/></svg></div>` })
const destIcon = (e) => L.divIcon({ className: 'pin', iconSize: [36, 36], iconAnchor: [18, 18], html: `<span class="pin-b">${e}</span>` })

export function NavMap({ pos, dest, mode, destEmoji = '📍', destLabel }) {
  const el = useRef(), map = useRef(), me = useRef(), dm = useRef(), line = useRef()
  const route = useRef(null), prog = useRef(0), off = useRef(0), lastReroute = useRef(0), follow = useRef(true), lastSpoken = useRef('')
  const [info, setInfo] = useState({ step: null, toStep: null, remain: null, eta: null, src: '', rerouting: true })
  const [following, setFollowing] = useState(true)
  const [voice, setVoice] = useState(() => store.get('partner.voice', false))
  const voiceRef = useRef(voice); voiceRef.current = voice
  const posRef = useRef(pos); posRef.current = pos
  const dkey = dest ? dest.lat + ',' + dest.lng : ''

  useEffect(() => {
    const c = pos || dest || { lat: -0.3031, lng: 36.08 }
    const m = L.map(el.current, { zoomControl: false }).setView([c.lat, c.lng], 16)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m)
    m.on('dragstart', () => { follow.current = false; setFollowing(false) })
    map.current = m
    setTimeout(() => { try { m.invalidateSize() } catch { /* gone */ } }, 300)
    return () => { try { m.remove() } catch { /* gone */ } map.current = null; me.current = dm.current = line.current = null }
    // eslint-disable-next-line
  }, [])

  const doRoute = useCallback(async (from) => {
    if (!dest || !from) return
    lastReroute.current = Date.now(); setInfo((i) => ({ ...i, rerouting: true }))
    const r = await fetchRoute(from, dest, mode).catch(() => null)
    if (!r) return
    route.current = r; prog.current = 0; off.current = 0
    if (map.current) {
      if (line.current) line.current.remove()
      line.current = L.polyline(r.line.map((p) => [p.lat, p.lng]), { color: r.source === 'osrm' ? '#1a73e8' : '#0B6B4B', weight: 6, opacity: 0.85, dashArray: r.source === 'osrm' ? null : '8 10' }).addTo(map.current)
      if (follow.current === false || !posRef.current) map.current.fitBounds(line.current.getBounds(), { padding: [60, 60], maxZoom: 17 })
    }
    update(posRef.current)
  }, [dkey, mode]) // eslint-disable-line

  function update(p) {
    const r = route.current
    if (!r || !p) return
    const s = snap(r.line, p, prog.current)
    prog.current = Math.max(prog.current, s.idx)
    const along = r.cum[s.idx] + (r.cum[s.idx + 1] != null ? (r.cum[s.idx + 1] - r.cum[s.idx]) * s.t : 0)
    const total = r.cum[r.cum.length - 1] || 1
    const remain = Math.max(0, total - along)
    const next = r.steps.find((st) => st.idx > prog.current && st.type !== 'depart') || r.steps[r.steps.length - 1]
    const toStep = next ? Math.max(0, r.cum[Math.min(next.idx, r.cum.length - 1)] - along) : remain
    const speed = p.speed > 1.5 ? p.speed : null
    const eta = r.source === 'osrm' ? (speed ? Math.max(remain / speed, (r.duration * remain) / total * 0.6) : (r.duration * remain) / total) : remain / 7
    setInfo({ step: next, toStep, remain, eta, src: r.source, rerouting: false, offRoute: s.d > 60 })
    if (s.d > 60) { off.current++; if (off.current >= 2 && Date.now() - lastReroute.current > 8000) doRoute(p) } else off.current = 0
    const txt = next ? maneuverText(next) : ''
    if (voiceRef.current && next && toStep < 120 && lastSpoken.current !== txt + next.idx) { lastSpoken.current = txt + next.idx; speak(`In ${Math.round(toStep / 10) * 10} metres, ${txt}`) }
  }

  useEffect(() => { route.current = null; if (line.current) { line.current.remove(); line.current = null } if (pos) doRoute(pos); else setInfo((i) => ({ ...i, rerouting: false })) }, [dkey, mode, !!pos]) // eslint-disable-line
  useEffect(() => {
    const m = map.current; if (!m) return
    if (dest) { if (!dm.current) dm.current = L.marker([dest.lat, dest.lng], { icon: destIcon(destEmoji) }).addTo(m); else dm.current.setLatLng([dest.lat, dest.lng]).setIcon(destIcon(destEmoji)) }
  }, [dkey, destEmoji]) // eslint-disable-line
  useEffect(() => {
    const m = map.current; if (!m || !pos) return
    if (!me.current) me.current = L.marker([pos.lat, pos.lng], { icon: arrowIcon(pos.heading), zIndexOffset: 1000 }).addTo(m)
    else { me.current.setLatLng([pos.lat, pos.lng]); me.current.setIcon(arrowIcon(pos.heading)) }
    if (follow.current) m.setView([pos.lat, pos.lng], Math.max(m.getZoom(), 16), { animate: true })
    update(pos)
  }, [pos?.lat, pos?.lng, pos?.heading]) // eslint-disable-line

  const recenter = () => { follow.current = true; setFollowing(true); if (pos) map.current?.setView([pos.lat, pos.lng], 17) }
  const arrived = info.remain != null && info.remain < 40
  return (
    <div className="pt-nav">
      <div className="pt-navbanner" role="status" aria-live="polite">
        {!pos ? <span>Waiting for GPS…</span> : info.rerouting && !info.step ? <span>Calculating route…</span> : arrived ? <><b className="pt-mi">⚑</b><div><b>You have arrived</b><div className="small">{destLabel}</div></div></> : (
          <><b className="pt-mi">{maneuverIcon(info.step)}</b><div className="grow"><b className="pt-man">{info.step ? maneuverText(info.step) : 'Head to destination'}</b><div className="small">{info.step && info.step.type !== 'arrive' ? `in ${fmtDist(info.toStep)}` : `${fmtDist(info.remain)} to go`}{info.offRoute ? ' · re-routing…' : ''}</div></div></>
        )}
        <button className="pt-vbtn" onClick={() => { setVoice(!voice); store.set('partner.voice', !voice) }} aria-pressed={voice} aria-label="Voice guidance">{voice ? '🔊' : '🔇'}</button>
      </div>
      <div ref={el} className="pt-navmap" aria-label="Navigation map" />
      {!following && <button className="pt-recenter" onClick={recenter}>⌖ Recenter</button>}
      <div className="pt-navbar">
        <div><b>{fmtDist(info.remain)}</b><span>remaining</span></div>
        <div><b>{fmtEta(info.eta)}</b><span>ETA</span></div>
        <div><b>{info.src === 'osrm' ? 'Road' : info.src ? 'Direct' : '-'}</b><span>{info.src === 'fallback' ? 'route offline' : 'route'}</span></div>
      </div>
    </div>
  )
}

/* =============================== ACTIVE JOB =============================== */
const FLOW = [['assigned', 'Go to pickup'], ['picked_up', 'Picked up'], ['on_the_way', 'On the way'], ['delivered', 'Delivered']]
export function ActivePage() {
  const toast = useToast()
  const nav = useNavigate()
  const { pos, online } = useRider()
  const { data, loading, error, reload } = useApi('/rider/active')
  const [sel, setSel] = useState(0)
  const [sheet, setSheet] = useState(null)
  const [busy, setBusy] = useState(false)
  useSocketEvent('order:update', () => reload())
  useInterval(reload, 30000)
  const list = data || []
  const o = list[Math.min(sel, list.length - 1)]
  if (loading && !data) return <div className="page pt-page"><Loading /></div>
  if (error && !data) return <div className="page pt-page"><ErrorBox error={error} onRetry={reload} /></div>
  if (!o) return <div className="page pt-page"><h1 className="h1">Active job</h1><Empty icon="🏍️" title="No active job" text="Accept a job from the Jobs board to start navigating."><button className="btn" onClick={() => nav('/partner/jobs')}>Find jobs</button></Empty></div>
  const stopIdx = o.stops ? o.stops.findIndex((x) => !x.doneAt) : -1
  const midStop = stopIdx >= 0 && stopIdx < o.stops.length - 1
  const toPickup = o.status === 'assigned'
  const dest = o.stops ? o.stops[stopIdx >= 0 ? stopIdx : o.stops.length - 1] : toPickup ? o.pickup : o.dropoff
  const destOk = dest && Number.isFinite(Number(dest.lat))
  const veh = (o.rider?.vehicle?.modes || [])[0] || o.mode
  const codeAtPickup = !!(o.laundry && o.leg === 'out')
  const budgeted = !o.provider && (o.quote?.budget || 0) > 0
  const stepIdx = FLOW.findIndex((s) => s[0] === o.status)
  const next = { assigned: ['picked_up', 'Confirm pickup'], picked_up: ['on_the_way', 'Start trip to drop-off'], on_the_way: ['delivered', 'Complete delivery'] }[o.status]
  const release = async () => { if (!confirm('Release this job? It will be offered to other riders.')) return; try { await api.post(`/rider/jobs/${o.id}/release`); toast('Job released'); reload() } catch (e) { toast(errMsg(e), 'err') } }
  const advance = async (body = {}) => {
    setBusy(true)
    try {
      await api.post(`/rider/orders/${o.id}/status`, { status: next[0], ...body, ...(pos ? { lat: pos.lat, lng: pos.lng } : {}) })
      toast(next[0] === 'delivered' ? 'Delivered - well done!' : 'Updated'); setSheet(null); reload()
    } catch (e) { toast(errMsg(e), 'err') } finally { setBusy(false) }
  }
  const doneStop = async (body) => {
    setBusy(true)
    try { await api.post(`/rider/orders/${o.id}/stops/${stopIdx}`, { ...body, ...(pos ? { lat: pos.lat, lng: pos.lng } : {}) }); toast('Stop done'); setSheet(null); reload() } catch (e) { toast(errMsg(e), 'err') } finally { setBusy(false) }
  }
  const press = () => {
    if (midStop) return setSheet('stop')
    if (o.stops) return setSheet('deliver')
    if (o.status === 'assigned' && (codeAtPickup || budgeted)) return setSheet('pickup')
    if (next[0] === 'delivered') return setSheet('deliver')
    advance()
  }
  const person = toPickup ? { label: o.provider?.name || o.pickup?.name || 'Pickup', phone: o.provider?.phone } : { label: o.customer?.name || 'Customer', phone: o.customer?.phone }
  return (
    <div className="page pt-page pt-active">
      {list.length > 1 && <div className="seg full">{list.map((x, i) => <button key={x.id} className={i === sel ? 'on' : ''} onClick={() => setSel(i)}>#{x.id}</button>)}</div>}
      {!online && <div className="pill-note">You are offline - go online (Jobs tab) so your position is shared with the customer.</div>}
      <div className="pt-activegrid">
        <div>
          {destOk ? <NavMap pos={pos} dest={dest} mode={veh} destEmoji={o.stops ? STOP_KINDS[dest.kind]?.emoji : toPickup ? '📦' : '🏁'} destLabel={dest.name} /> : <div className="card">This job has no map location. Use the address below.</div>}
          {destOk && <div className="row gap8 pt-deeplinks"><a className="btn ghost sm grow" href={gmapsLink(dest, veh)} target="_blank" rel="noreferrer">Open Google Maps</a><a className="btn ghost sm grow" href={`https://waze.com/ul?ll=${dest.lat},${dest.lng}&navigate=yes`} target="_blank" rel="noreferrer">Open Waze</a></div>}
        </div>
        <div className="stack">
          <div className="card stack">
            <div className="row between"><b>#{o.id} · {o.categoryName}</b><span className="pt-pill cap green">{o.mode}</span></div>
            <Urgency order={o} />
            {o.stops ? <ol className="stoplist">{o.stops.map((x, i) => (
              <li key={i} className={x.doneAt ? 'done' : ''}><span className="stopnum">{x.doneAt ? '✓' : i + 1}</span><span>{STOP_KINDS[x.kind]?.emoji} <b>{x.name}</b><small>{x.landmark}{x.budget ? ` · up to ${money(x.budget)}` : ''}</small>{i === stopIdx && x.instructions && <small>📝 {x.instructions}</small>}{i === stopIdx && x.contactPhone && <a className="linkbtn" href={telLink(x.contactPhone)}>📞 {x.contactName || x.contactPhone}</a>}</span></li>))}</ol>
              : <ol className="pt-flow">{FLOW.map(([k, l], i) => <li key={k} className={i < stepIdx ? 'done' : i === stepIdx ? 'now' : ''}><span>{i < stepIdx ? '✓' : i + 1}</span>{l}</li>)}</ol>}
            <div className="small"><b>{toPickup ? '📦 Pickup' : '🏁 Drop-off'}:</b> {dest?.name}{dest?.landmark ? ' · ' + dest.landmark : ''}</div>
            {!toPickup && o.pickup && <div className="small muted">From {o.pickup.name}</div>}
            {o.notes && <p className="pt-note">📝 {o.notes}</p>}
            {o.rideNotes && <p className="pt-note">🏍️ {o.rideNotes}</p>}
            <div className="row gap8 wrap">
              {person.phone && <a className="btn ghost sm" href={telLink(person.phone)}>📞 Call {person.label.split(' ')[0]}</a>}
              {person.phone && <a className="btn ghost sm" href={waLink(person.phone, `Hi, this is your Shughuli rider for order ${o.id}.`)} target="_blank" rel="noreferrer">WhatsApp</a>}
              {o.customer?.phone && toPickup && <a className="btn ghost sm" href={telLink(o.customer.phone)}>📞 Customer</a>}
            </div>
            {o.cashToCollect > 0 && <div className="pt-cash">💵 Collect <b>{money(o.cashToCollect)}</b> cash from the customer on delivery</div>}
            {budgeted && toPickup && <div className="small muted">Buy items up to {money(o.quote.budget)}. Upload the receipt at pickup.</div>}
            <div className="row between small"><span className="muted">You earn</span><b className="green">{money(o.earning)}</b></div>
            {next && <button className="btn lg full" disabled={busy} onClick={press}>{midStop ? `Done: ${dest.name}` : o.stops ? 'Complete delivery' : next[1]}</button>}
            {o.status === 'assigned' && <button className="linkbtn" style={{ color: 'var(--red)' }} onClick={release}>Release this job</button>}
          </div>
        </div>
      </div>
      {sheet === 'stop' && <StopSheet o={o} stop={dest} busy={busy} onClose={() => setSheet(null)} onGo={doneStop} />}
      {sheet === 'pickup' && <PickupSheet o={o} codeAtPickup={codeAtPickup} budgeted={budgeted} busy={busy} onClose={() => setSheet(null)} onGo={advance} />}
      {sheet === 'deliver' && <DeliverSheet o={o} busy={busy} onClose={() => setSheet(null)} onGo={advance} codeNeeded={!codeAtPickup} />}
    </div>
  )
}
function StopSheet({ o, stop, busy, onClose, onGo }) {
  const [spent, setSpent] = useState(''), [receipt, setReceipt] = useState('')
  const pays = stop.budget > 0
  const needReceipt = pays && o.payMethod !== 'cash' && Number(spent) > 0
  return (
    <Sheet title={stop.name} onClose={onClose}>
      {stop.instructions && <p className="pt-note">📝 {stop.instructions}</p>}
      {pays && <><TextIn label="What you paid here (KES)" type="number" min="0" value={spent} onChange={setSpent} hint={`Budget ${money(stop.budget)}`} /><Upload label={needReceipt ? 'Receipt photo (required)' : 'Receipt photo'} value={receipt} onChange={setReceipt} capture="environment" /></>}
      <button className="btn full lg" disabled={busy || (pays && spent === '') || (needReceipt && !receipt)} onClick={() => onGo({ ...(pays ? { spent: Number(spent) } : {}), ...(receipt ? { receiptUrl: receipt } : {}) })}>{busy ? 'Saving…' : 'Stop done, next'}</button>
    </Sheet>
  )
}
function PickupSheet({ o, codeAtPickup, budgeted, busy, onClose, onGo }) {
  const [code, setCode] = useState(''), [total, setTotal] = useState(''), [receipt, setReceipt] = useState(''), [got, setGot] = useState(false), [shopCode, setShopCode] = useState('')
  const shop = !!o.provider && o.kind !== 'service' && !codeAtPickup
  const waitPay = o.paymentMode === 'direct' && !o.shopPaymentConfirmedAt
  const needReceipt = budgeted && o.payMethod !== 'cash'
  const cap = Math.floor((o.quote?.budget || 0) * 1.1)
  return (
    <Sheet title="Confirm pickup" onClose={onClose}>
      {codeAtPickup && <><p className="muted small">The customer is with you - ask for their handover code.</p><TextIn label="Handover code" value={code} onChange={setCode} inputMode="numeric" maxLength={6} /></>}
      {shop && waitPay && <div className="pill-note" data-testid="wait-shop-pay">💳 The customer pays this shop directly. Wait until the shop marks <b>payment confirmed</b> before taking the goods.</div>}
      {shop && !waitPay && <><p className="muted small">Collect the goods from {o.provider.name}. Enter the shop's pickup code (shown in their app) or tick "goods received".</p>
        <TextIn label="Shop pickup code (optional)" value={shopCode} onChange={setShopCode} inputMode="numeric" maxLength={6} />
        <label className="check"><input type="checkbox" checked={got} onChange={(e) => setGot(e.target.checked)} /><span>I have received all the goods</span></label></>}
      {budgeted && <><TextIn label="Actual items total (KES)" type="number" min="0" value={total} onChange={setTotal} hint={`Customer budget ${money(o.quote.budget)}`} /><Upload label={needReceipt ? 'Receipt photo (required - Shughuli pays you back from the held budget)' : 'Receipt photo'} value={receipt} onChange={setReceipt} capture="environment" /></>}
      <button className="btn full" disabled={busy || (codeAtPickup && !code.trim()) || (budgeted && total === '') || (needReceipt && !receipt) || (shop && (waitPay || (!got && !shopCode.trim())))} onClick={() => onGo({ ...(codeAtPickup ? { code: code.trim() } : {}), ...(shop ? { goodsReceived: got || !!shopCode.trim(), ...(shopCode.trim() ? { code: shopCode.trim() } : {}) } : {}), ...(budgeted && total !== '' ? { actualItemsTotal: Number(total) } : {}), ...(receipt ? { receiptUrl: receipt } : {}) })}>{busy ? 'Saving…' : 'Confirm picked up'}</button>
    </Sheet>
  )
}
function DeliverSheet({ o, busy, onClose, onGo, codeNeeded }) {
  const [code, setCode] = useState(''), [proof, setProof] = useState(''), [cash, setCash] = useState(false)
  const needCash = o.cashToCollect > 0
  const isDeliver = o.status === 'on_the_way' || o.status === 'picked_up'
  return (
    <Sheet title={o.status === 'picked_up' ? 'Start trip / deliver' : 'Complete delivery'} onClose={onClose}>
      {codeNeeded && <><p className="muted small">Ask the customer for their handover code.</p><TextIn label="Handover code" value={code} onChange={setCode} inputMode="numeric" maxLength={6} autoFocus /></>}
      {needCash && <label className="check pt-cash"><input type="checkbox" checked={cash} onChange={(e) => setCash(e.target.checked)} /> I collected {money(o.cashToCollect)} cash</label>}
      <Upload label="Proof of delivery photo (optional)" value={proof} onChange={setProof} capture="environment" />
      <button className="btn full lg" disabled={busy || (codeNeeded && !code.trim()) || (needCash && !cash)} onClick={() => onGo({ ...(codeNeeded ? { code: code.trim() } : {}), ...(proof ? { proofUrl: proof } : {}) })}>{busy ? 'Saving…' : 'Mark delivered'}</button>
    </Sheet>
  )
}
