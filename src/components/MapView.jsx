import React, { useEffect, useRef } from 'react'
import L from 'leaflet'

// Thin Leaflet wrapper using OpenStreetMap tiles (free; switch to Mapbox/Google for production traffic).
// markers: [{id?, lat, lng, emoji, label, cls}]   line: [{lat,lng}]   fitKey: change to re-fit bounds
export default function MapView({ markers = [], line = null, height = 260, center, zoom = 13, onPick, fitKey = 'x', rounded = true }) {
  const el = useRef(null)
  const map = useRef(null)
  const layer = useRef(null)
  const ptsRef = useRef([])

  useEffect(() => {
    map.current = L.map(el.current, { zoomControl: false, attributionControl: true }).setView([center.lat, center.lng], zoom)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map.current)
    layer.current = L.layerGroup().addTo(map.current)
    const t = setTimeout(() => { try { map.current && map.current.invalidateSize({ animate: false }) } catch { /* unmounted */ } }, 250)
    return () => { clearTimeout(t); try { map.current.stop(); map.current.off(); map.current.remove() } catch { /* already gone */ } map.current = null }
    // eslint-disable-next-line
  }, [])

  useEffect(() => {
    if (!map.current) return
    layer.current.clearLayers()
    const pts = []
    if (line && line.length > 1) {
      L.polyline(line.map((p) => [p.lat, p.lng]), { color: '#0B6B4B', weight: 4, opacity: 0.85, dashArray: '6 8' }).addTo(layer.current)
      line.forEach((p) => pts.push([p.lat, p.lng]))
    }
    markers.forEach((m) => {
      const icon = L.divIcon({
        className: 'pin',
        html: `<span class="pin-b ${m.cls || ''}">${m.emoji || '📍'}</span>`,
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      })
      const mk = L.marker([m.lat, m.lng], { icon }).addTo(layer.current)
      if (m.label) mk.bindTooltip(m.label)
      if (onPick) mk.on('click', () => onPick(m))
      pts.push([m.lat, m.lng])
    })
    ptsRef.current = pts
  }, [markers, line, onPick])

  useEffect(() => {
    if (!map.current) return
    const pts = ptsRef.current
    if (pts.length > 1) map.current.fitBounds(pts, { padding: [36, 36], maxZoom: 16, animate: false })
    else if (pts.length === 1) map.current.setView(pts[0], 15, { animate: false })
  }, [fitKey])

  return <div ref={el} className="map" style={{ height, borderRadius: rounded ? 16 : 0 }} />
}
