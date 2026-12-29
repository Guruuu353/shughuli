import React, { useEffect, useState } from 'react'
import { api } from '../api/client'
import { currentSubscription, disablePush, enablePush, pushSupported } from '../lib/push'

export default function PushCard() {
  const [on, setOn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  useEffect(() => { currentSubscription().then((s) => setOn(!!s && Notification.permission === 'granted')).catch(() => {}) }, [])
  const toggle = async () => {
    setBusy(true); setMsg('')
    try { if (on) { await disablePush(); setOn(false) } else { await enablePush(); setOn(true); await api.post('/push/test', {}) } }
    catch (e) { setMsg(e.message) }
    finally { setBusy(false) }
  }
  return (
    <div className="card" data-testid="push-card">
      <div className="row between"><b>📲 Phone notifications</b>
        <button type="button" className={'switch ' + (on ? 'on' : '')} role="switch" aria-checked={on} aria-label="Phone notifications" disabled={busy} onClick={toggle}><i /></button></div>
      <p className="muted small">Order updates, new jobs and nearby-rider alerts, even when the app is closed.{!pushSupported() && ' On iPhone, add the app to your home screen first.'}</p>
      {msg && <p className="err small" role="alert">{msg}</p>}
    </div>
  )
}
