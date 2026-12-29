import React, { useEffect, useState } from 'react'
import { api } from '../api/client'
import { useStore } from '../lib/store'
import { dismissPasskey, enablePasskey, forgetPasskeyHere, passkeyDismissed, passkeyOnThisDevice, passkeySupported } from '../lib/passkey'
import { Sheet } from './ui'

// Card on the account page: turn fingerprint sign-in on, see devices, remove them.
export function FingerprintCard() {
  const { toast } = useStore()
  const [ok, setOk] = useState(null)
  const [items, setItems] = useState([])
  const [busy, setBusy] = useState(false)
  const load = () => api.get('/auth/passkeys').then((r) => setItems(r.items)).catch(() => {})
  useEffect(() => { passkeySupported().then(setOk); load(); window.addEventListener('passkeys', load); return () => window.removeEventListener('passkeys', load) }, [])
  const add = async () => { setBusy(true); try { await enablePasskey(); toast('Fingerprint sign-in is on', 'ok'); load() } catch (e) { toast(e.message, 'err') } finally { setBusy(false) } }
  const remove = async (id) => { try { await api.del(`/auth/passkeys/${encodeURIComponent(id)}`); forgetPasskeyHere(); toast('Removed', 'ok'); load() } catch (e) { toast(e.message, 'err') } }
  return (
    <div className="card stack" data-testid="fingerprint-card">
      <b>👆 Fingerprint sign-in</b>
      <p className="muted small">Sign in with your fingerprint or face. It stays on your phone; Shughuli never receives it.</p>
      {items.map((k) => <div key={k.id} className="row between small"><span>📱 {k.deviceName} · added {new Date(k.createdAt).toLocaleDateString('en-KE')}</span><button type="button" className="linkbtn" onClick={() => remove(k.id)}>Remove</button></div>)}
      {ok === false ? <span className="small muted">This browser or device has no fingerprint or screen lock available.</span>
        : <button type="button" className="btn" onClick={add} disabled={busy || ok == null}>{busy ? 'Waiting for your finger…' : items.length ? 'Add this phone' : 'Turn on fingerprint sign-in'}</button>}
    </div>
  )
}

// Asked once after signing in with a password.
export function FingerprintOffer() {
  const { toast } = useStore()
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (!passkeyOnThisDevice() && !passkeyDismissed() && sessionStorage.getItem('shughuli.offerfp')) passkeySupported().then(setShow) }, [])
  const close = () => { dismissPasskey(); sessionStorage.removeItem('shughuli.offerfp'); setShow(false) }
  if (!show) return null
  return (
    <Sheet title="Sign in faster next time?" onClose={close}>
      <div className="center" style={{ fontSize: 54 }}>👆</div>
      <p className="center">Use your fingerprint or face instead of typing your password.</p>
      <button className="btn full" disabled={busy} onClick={async () => { setBusy(true); try { await enablePasskey(); window.dispatchEvent(new Event('passkeys')); toast('Fingerprint sign-in is on', 'ok'); sessionStorage.removeItem('shughuli.offerfp'); setShow(false) } catch (e) { toast(e.message, 'err'); setBusy(false) } }}>Turn it on</button>
      <button className="btn ghost full" onClick={close}>Not now</button>
    </Sheet>
  )
}
