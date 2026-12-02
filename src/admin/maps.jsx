import React, { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

const NAKURU = [-0.3031, 36.08]
const icon = (m) => L.divIcon({ className: 'a-pin ' + (m.cls || '') + (m.sel ? ' sel' : ''), html: `<span>${m.emoji || '📍'}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] })

// markers: [{id, lat, lng, emoji, cls, label, sel}]   lines: [[{lat,lng},{lat,lng}], ...]
// Markers are diffed by id so moving riders glide instead of re-rendering the whole layer.
export default function MapPanel({ markers = [], lines = [], height = 300, onPick, fitKey = 'x', focus, className = '' }) {
  const el = useRef(null), map = useRef(null), group = useRef(null), lineGroup = useRef(null), pins = useRef(new Map()), ptsRef = useRef([]), pick = useRef(onPick)
  pick.current = onPick

  useEffect(() => {
    map.current = L.map(el.current, { zoomControl: true, attributionControl: true }).setView(NAKURU, 13)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map.current)
    lineGroup.current = L.layerGroup().addTo(map.current)
    group.current = L.layerGroup().addTo(map.current)
    const t = setTimeout(() => { try { map.current?.invalidateSize({ animate: false }) } catch { /* gone */ } }, 250)
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { try { map.current?.invalidateSize({ animate: false }) } catch { /* gone */ } }) : null
    ro?.observe(el.current)
    return () => { clearTimeout(t); ro?.disconnect(); try { map.current.stop(); map.current.off(); map.current.remove() } catch { /* gone */ } map.current = null; pins.current = new Map() }
  }, [])

  useEffect(() => {
    if (!map.current) return
    const seen = new Set()
    markers.forEach((m) => {
      if (m.lat == null || m.lng == null) return
      const key = String(m.id); seen.add(key)
      const cur = pins.current.get(key)
      const sig = (m.cls || '') + (m.sel ? '1' : '0') + (m.emoji || '')
      if (cur) {
        cur.mk.setLatLng([m.lat, m.lng])
        if (cur.sig !== sig) { cur.mk.setIcon(icon(m)); cur.sig = sig }
        cur.mk.setTooltipContent(m.label || '')
        cur.m = m
      } else {
        const mk = L.marker([m.lat, m.lng], { icon: icon(m), keyboard: true, title: m.label || '' }).addTo(group.current)
        if (m.label) mk.bindTooltip(m.label)
        const rec = { mk, sig, m }
        mk.on('click', () => pick.current && pick.current(rec.m))
        pins.current.set(key, rec)
      }
    })
    for (const [k, rec] of pins.current) if (!seen.has(k)) { group.current.removeLayer(rec.mk); pins.current.delete(k) }
    lineGroup.current.clearLayers()
    lines.forEach((ln) => L.polyline(ln.map((p) => [p.lat, p.lng]), { color: '#2563EB', weight: 3, opacity: 0.75, dashArray: '6 8' }).addTo(lineGroup.current))
    ptsRef.current = markers.filter((m) => m.lat != null).map((m) => [m.lat, m.lng])
  }, [markers, lines])

  useEffect(() => {
    if (!map.current) return
    const pts = ptsRef.current
    if (pts.length > 1) map.current.fitBounds(pts, { padding: [40, 40], maxZoom: 16, animate: false })
    else if (pts.length === 1) map.current.setView(pts[0], 15, { animate: false })
  }, [fitKey]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (focus && map.current) map.current.setView([focus.lat, focus.lng], Math.max(map.current.getZoom(), 15), { animate: true }) }, [focus?.lat, focus?.lng]) // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className={'a-map ' + className} style={{ height }} role="application" aria-label="Map" />
}
