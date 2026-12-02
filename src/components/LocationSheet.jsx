import React, { useState } from 'react'
import { Sheet } from './ui'
import { useStore } from '../lib/store'

export default function LocationSheet({ onClose, onAskConsent }) {
  const { catalog, area, setArea, locate, gps, toast } = useStore()
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const useGps = async () => {
    setBusy(true); setErr('')
    try { await locate(); toast('Using your current location', 'ok'); onAskConsent?.(); onClose() } catch (e) { setErr(e.message); setBusy(false) }
  }
  return (
    <Sheet title="Where are you?" onClose={onClose}>
      <button className="btn ghost full" onClick={useGps} disabled={busy}>{busy ? 'Locating…' : '📡 Use my current location'}</button>
      {err && <p className="err small" role="alert">{err}</p>}
      <div className="list-sel">
        {(catalog.areas || []).map((a) => (
          <button key={a.id} className={'sel ' + (!gps && area.id === a.id ? 'on' : '')} onClick={() => { setArea(a.id); onClose() }}>
            <b>{a.name}</b><span className="muted small">{a.zone}</span>
          </button>
        ))}
      </div>
    </Sheet>
  )
}
