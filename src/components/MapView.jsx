import React, { useEffect, useRef, useState } from 'react'
import L from 'leaflet'

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
const pinSize = (z) => (z <= 11 ? 22 : z <= 12 ? 26 : z <= 13 ? 30 : 36)
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

/**
 * Leaflet wrapper (OpenStreetMap tiles). Reusable, expandable to full screen.
 *  markers: [{id?, lat, lng, emoji, label, cls, group, cluster:false, smooth:true}]   routes: [{id, points:[{lat,lng}], color, dashed, animate, weight}]
 *  line: legacy dashed straight line   pin: {lat,lng} draggable pin (onPinMove)   onMapClick   onPick(marker)   fitKey: change to re-fit
 *  cluster: group markers when zoomed out (< clusterBelow)  labelFrom: labels appear from this zoom  overlay: JSX over the map (layer toggles, legend)
 *  Markers keep their identity (by id) and glide between positions; routes draw in.
 */
export default function MapView({ markers = [], routes = [], line = null, height = 260, center, zoom = 13, onPick, fitKey = 'x', rounded = true,
  expandable = true, cluster = false, labelFrom = 15, pin = null, onPinMove, onMapClick, overlay = null, legend = null, fitPad = 36 }) {
  const el = useRef(null)
  const map = useRef(null)
  const mks = useRef(new Map())
  const rts = useRef(new Map())
  const pinRef = useRef(null)
  const cb = useRef({})
  cb.current = { onPick, onPinMove, onMapClick }
  const [z, setZ] = useState(zoom)
  const [full, setFull] = useState(false)

  useEffect(() => {
    const m = L.map(el.current, { zoomControl: false, attributionControl: true }).setView([center.lat, center.lng], zoom)
    map.current = m
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m)
    if (expandable) L.control.zoom({ position: 'bottomright' }).addTo(m)
    m.on('zoomend', () => setZ(m.getZoom()))
    m.on('click', (e) => cb.current.onMapClick?.(e.latlng.lat, e.latlng.lng))
    setZ(m.getZoom())
    const t = setTimeout(() => { try { m.invalidateSize({ animate: false }) } catch { /* unmounted */ } }, 250)
    const mk = mks.current, rt = rts.current
    return () => { clearTimeout(t); try { m.stop(); m.off(); m.remove() } catch { /* already gone */ } map.current = null; mk.clear(); rt.clear(); pinRef.current = null }
    // eslint-disable-next-line
  }, [])

  useEffect(() => { const t = setTimeout(() => map.current?.invalidateSize({ animate: false }), 60); return () => clearTimeout(t) }, [full, height])
  useEffect(() => {
    if (!full) return
    const k = (e) => e.key === 'Escape' && setFull(false)
    document.addEventListener('keydown', k); document.body.classList.add('map-full')
    return () => { document.removeEventListener('keydown', k); document.body.classList.remove('map-full') }
  }, [full])

  // ---- markers (diffed by id, clustered when far out, tweened when they move) ----
  useEffect(() => {
    const m = map.current
    if (!m) return
    let list = markers.map((x, i) => ({ ...x, id: x.id ?? `${x.emoji || ''}${x.lat.toFixed(5)},${x.lng.toFixed(5)}#${i}` }))
    // Every place stays visible. Zoomed out, pins get smaller and ones that would sit on top of each other fan out.
    if (cluster) {
      const size = pinSize(z)
      const taken = []
      list = list.map((x) => {
        if (x.cluster === false) return x
        const p = m.project([x.lat, x.lng], z)
        const free = (q) => !taken.some((t) => Math.hypot(t.x - q.x, t.y - q.y) < size * 0.82)
        let spot = p
        for (let i = 1; !free(spot) && i < 60; i++) { // walk outwards on a spiral
          const r = size * 0.45 * Math.sqrt(i), a = i * 2.4
          spot = L.point(p.x + r * Math.cos(a), p.y + r * Math.sin(a))
        }
        taken.push(spot)
        const ll = spot === p ? { lat: x.lat, lng: x.lng } : m.unproject(spot, z)
        return { ...x, lat: ll.lat, lng: ll.lng, smooth: false }
      })
    }
    const seen = new Set()
    for (const x of list) {
      seen.add(x.id)
      const sig = [x.emoji, x.label, x.cls].join('|')
      const html = `<span class="pin-b ${esc(x.cls || '')}">${esc(x.emoji || '📍')}</span>${x.label ? `<span class="pin-l">${esc(x.label)}</span>` : ''}`
      let rec = mks.current.get(x.id)
      if (!rec) {
        const marker = L.marker([x.lat, x.lng], { icon: L.divIcon({ className: 'pin', html, iconSize: [36, 36], iconAnchor: [18, 18] }), keyboard: true, title: x.label || '' }).addTo(m)
        marker.on('click', () => cb.current.onPick?.(rec.data))
        rec = { marker, sig, data: x, pos: { lat: x.lat, lng: x.lng }, raf: 0 }
        mks.current.set(x.id, rec)
        if (x.label) marker.bindTooltip(x.label, { direction: 'top', offset: [0, -14] })
      } else {
        rec.data = x
        if (rec.sig !== sig) { rec.marker.setIcon(L.divIcon({ className: 'pin', html, iconSize: [36, 36], iconAnchor: [18, 18] })); rec.sig = sig }
        const a = rec.pos, b = { lat: x.lat, lng: x.lng }
        if (a.lat !== b.lat || a.lng !== b.lng) {
          cancelAnimationFrame(rec.raf)
          if (reduced() || x.smooth === false || Math.abs(a.lat - b.lat) + Math.abs(a.lng - b.lng) > 0.05) { rec.marker.setLatLng([b.lat, b.lng]); rec.pos = b } else {
            const t0 = performance.now(), D = 1200
            const step = (t) => {
              const k = Math.min(1, (t - t0) / D), e = k < 0.5 ? 2 * k * k : 1 - ((-2 * k + 2) ** 2) / 2
              rec.pos = { lat: a.lat + (b.lat - a.lat) * e, lng: a.lng + (b.lng - a.lng) * e }
              rec.marker.setLatLng([rec.pos.lat, rec.pos.lng])
              if (k < 1) rec.raf = requestAnimationFrame(step)
            }
            rec.raf = requestAnimationFrame(step)
          }
        }
      }
    }
    for (const [id, rec] of mks.current) if (!seen.has(id)) { cancelAnimationFrame(rec.raf); rec.marker.remove(); mks.current.delete(id) }
  }, [markers, z, cluster])

  // ---- routes ----
  useEffect(() => {
    const m = map.current
    if (!m) return
    const all = [...routes]
    if (line && line.length > 1) all.push({ id: '_line', points: line, dashed: true })
    const seen = new Set()
    for (const r of all) {
      if (!r.points || r.points.length < 2) continue
      const id = r.id || 'r'
      seen.add(id)
      const sig = r.points.length + ':' + r.points[0].lat + ',' + r.points[0].lng + ':' + r.points[r.points.length - 1].lat + ',' + r.points[r.points.length - 1].lng + (r.color || '')
      const cur = rts.current.get(id)
      if (cur && cur.sig === sig) continue
      cur?.poly.remove()
      const poly = L.polyline(r.points.map((p) => [p.lat, p.lng]), { color: r.color || '#0B6B4B', weight: r.weight || 5, opacity: 0.88, lineCap: 'round', lineJoin: 'round', dashArray: r.dashed ? '6 8' : null, className: 'route-line' }).addTo(m)
      rts.current.set(id, { poly, sig })
      const path = poly.getElement()
      if (path && r.animate !== false && !r.dashed && !reduced() && !cur) {
        try {
          const len = path.getTotalLength()
          path.style.strokeDasharray = String(len); path.style.strokeDashoffset = String(len)
          path.getBoundingClientRect()
          path.style.transition = 'stroke-dashoffset 1.3s ease-out'
          path.style.strokeDashoffset = '0'
          setTimeout(() => { path.style.transition = ''; path.style.strokeDasharray = '' }, 1400)
        } catch { /* svg not measurable */ }
      }
    }
    for (const [id, rec] of rts.current) if (!seen.has(id)) { rec.poly.remove(); rts.current.delete(id) }
  }, [routes, line])

  // ---- draggable pin ----
  useEffect(() => {
    const m = map.current
    if (!m) return
    if (!pin) { pinRef.current?.remove(); pinRef.current = null; return }
    if (!pinRef.current) {
      const mk = L.marker([pin.lat, pin.lng], { draggable: true, zIndexOffset: 900, icon: L.divIcon({ className: 'pin', html: '<span class="pin-drop">📍</span>', iconSize: [36, 44], iconAnchor: [18, 42] }), title: 'Drag to the exact spot' }).addTo(m)
      mk.on('dragend', () => { const p = mk.getLatLng(); cb.current.onPinMove?.(p.lat, p.lng) })
      pinRef.current = mk
    } else pinRef.current.setLatLng([pin.lat, pin.lng])
  }, [pin?.lat, pin?.lng, !!pin]) // eslint-disable-line

  // ---- fit ----
  useEffect(() => {
    const m = map.current
    if (!m) return
    const pts = []
    markers.forEach((x) => x.fit !== false && pts.push([x.lat, x.lng]))
    routes.forEach((r) => (r.points || []).forEach((p) => pts.push([p.lat, p.lng])))
    if (line) line.forEach((p) => pts.push([p.lat, p.lng]))
    if (pin && !pts.length) pts.push([pin.lat, pin.lng])
    if (pts.length > 1) m.fitBounds(pts, { padding: [fitPad, fitPad], maxZoom: 16, animate: false })
    else if (pts.length === 1) m.setView(pts[0], 15, { animate: false })
    // eslint-disable-next-line
  }, [fitKey])

  return (
    <div className={'mapwrap ' + (full ? 'full ' : '') + (z >= labelFrom ? 'labels-on' : '') + (cluster ? ' pins-' + pinSize(z) : '')} style={full ? undefined : { height }}>
      <div ref={el} className="map" style={{ height: '100%', borderRadius: rounded && !full ? 16 : 0 }} />
      {expandable && <button type="button" className="map-btn" onClick={() => setFull(!full)} aria-label={full ? 'Close full screen map' : 'Open full screen map'} title={full ? 'Close' : 'Full screen'}>{full ? '✕' : '⛶'}</button>}
      {overlay && <div className="map-overlay">{overlay}</div>}
      {legend && <div className="map-legend" aria-label="Map legend">{legend}</div>}
    </div>
  )
}
