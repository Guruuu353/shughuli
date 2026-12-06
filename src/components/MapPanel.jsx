import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import MapView from './MapView'
import { Sheet } from './ui'

/**
 * Expandable map with layer toggles, legend and a details sheet.
 *  layers: [{key, label, emoji, markers:[{id,lat,lng,emoji,label,info:{title,sub,lines[],to,toLabel}}], on?:bool, cluster?:bool}]
 *  routes: [{id, points, color, dashed}]   extraMarkers: always shown (rider, endpoints)
 */
export default function MapPanel({ layers, routes = [], extraMarkers = [], height = 320, center, fitKey, zoom = 13, legendRoutes = null, onPick }) {
  const [off, setOff] = useState(() => Object.fromEntries(layers.filter((l) => l.on === false).map((l) => [l.key, true])))
  const [sel, setSel] = useState(null)
  const allRoutes = useMemo(() => [...layers.filter((l) => !off[l.key]).flatMap((l) => l.routes || []), ...routes], [layers, off, routes])
  const markers = useMemo(() => [
    ...layers.filter((l) => !off[l.key]).flatMap((l) => (l.markers || []).map((m) => ({ ...m, group: l.key, cluster: l.cluster !== false && m.cluster !== false }))),
    ...extraMarkers.map((m) => ({ ...m, cluster: false })),
  ], [layers, off, extraMarkers])
  const toggles = (
    <div className="layer-toggles" role="group" aria-label="Map layers">
      {layers.map((l) => (
        <button key={l.key} type="button" className={'chip sm ' + (off[l.key] ? '' : 'on')} aria-pressed={!off[l.key]} onClick={() => setOff({ ...off, [l.key]: !off[l.key] })}>
          {l.emoji} {l.label}{l.markers?.length ? ` (${l.markers.length})` : ''}
        </button>
      ))}
    </div>
  )
  const legend = (
    <>
      {layers.filter((l) => !off[l.key]).map((l) => <span key={l.key}><i>{l.emoji}</i>{l.label}</span>)}
      {legendRoutes || (allRoutes.length > 0 && !layers.some((l) => l.routes?.length) && <span><i className="legend-line" />Route</span>)}
      <span className="muted">Zoom in for names</span>
    </>
  )
  const pick = (m) => { onPick?.(m); if (m.info) setSel(m.info) }
  return (
    <>
      <MapView height={height} center={center} zoom={zoom} fitKey={fitKey} markers={markers} routes={allRoutes} cluster onPick={pick} overlay={toggles} legend={legend} />
      {sel && (
        <Sheet title={sel.title} onClose={() => setSel(null)}>
          {sel.sub && <p className="muted">{sel.sub}</p>}
          {(sel.lines || []).map((l, i) => <div key={i} className="small">{l}</div>)}
          {sel.to && <Link className="btn full" to={sel.to} onClick={() => setSel(null)}>{sel.toLabel || 'Open'}</Link>}
        </Sheet>
      )}
    </>
  )
}
