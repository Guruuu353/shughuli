import React, { useState } from 'react'
import PushCard from '../components/PushCard'
import NewPassword, { passwordProblem } from '../components/NewPassword'
import { Link, useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import { useAuth } from '../auth/AuthProvider'
import { useInstall } from '../lib/hooks'
import { api } from '../api/client'
import { money } from '../lib/geo'
import { FingerprintCard } from '../components/Fingerprint'
import { useTheme } from '../lib/theme'

export default function Me({ askConsent }) {
  const { user, patchUser, refresh, signOut, notifs } = useAuth()
  const { t, lang, setLang, toast } = useStore()
  const nav = useNavigate()
  const { canInstall, installed, prompt } = useInstall()
  const [f, setF] = useState({ name: user.name, email: user.email || '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [pw, setPw] = useState(null)
  const [theme, setTheme] = useTheme()
  const dirty = f.name !== user.name || f.email !== (user.email || '')
  const save = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try { await patchUser({ name: f.name, email: f.email || '' }); toast('Profile saved', 'ok') } catch (e2) { setErr(e2.message + (e2.fields ? ' ' + Object.values(e2.fields).join(' ') : '')) } finally { setBusy(false) }
  }
  const consent = async (on) => {
    if (on) return askConsent()
    try { await api.patch('/me/consent', { location: false }); await refresh(); toast('Location sharing is off', 'ok') } catch (e) { toast(e.message, 'err') }
  }
  const changePw = async (e) => {
    e.preventDefault()
    const bad = passwordProblem(pw.next, pw.again || ''); if (bad) return setPw({ ...pw, err: bad })
    try { await api.post('/me/password', { current: pw.current, next: pw.next }); toast('Password changed', 'ok'); setPw(null) } catch (e2) { setPw({ ...pw, err: e2.message }) }
  }
  const delAccount = () => {
    if (window.confirm('Request deletion of your account and data? Support will confirm by phone before anything is removed.')) nav('/me/support?subject=' + encodeURIComponent('Delete my account') )
  }
  return (
    <div className="page">
      <h1 className="h1">{t('me')}</h1>
      <form className="card stack" onSubmit={save}>
        <div className="field"><label htmlFor="pn">Name</label><input id="pn" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} /></div>
        <div className="field"><label>Phone (M-Pesa)</label><input value={'0' + String(user.phone).replace(/^254/, '')} readOnly aria-readonly="true" /></div>
        <div className="field"><label htmlFor="pe">Email</label><input id="pe" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
        {err && <p className="err small" role="alert">{err}</p>}
        <button className="btn" disabled={!dirty || busy}>{busy ? 'Saving…' : t('save')}</button>
      </form>

      <Link to="/wallet" className="card row between"><b>👛 {t('wallet')}</b><b className="green">{money(user.walletBalance)} ›</b></Link>
      <Link to="/notifications" className="card row between"><b>🔔 {t('notifications')}</b><span>{notifs.unread > 0 && <i className="count" style={{ display: 'inline-grid' }}>{notifs.unread}</i>} ›</span></Link>
      <Link to="/me/addresses" className="card row between"><b>📍 Saved addresses</b><span>›</span></Link>
      <Link to="/stations" className="card row between"><b>🏪 {t('stations')}</b><span>›</span></Link>
      {user.roles?.includes('admin') && <Link to="/admin" className="card row between"><b>🛠️ Admin console</b><span>›</span></Link>}
      <Link to="/partner" className="card row between"><b>💼 {user.roles?.some((r) => r === 'provider' || r === 'rider') ? 'Partner dashboard' : t('becomePartner')}</b><span>›</span></Link>

      <div className="card row between"><b>🌍 {t('language')}</b>
        <div className="seg" role="group"><button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>English</button><button className={lang === 'sw' ? 'on' : ''} onClick={() => setLang('sw')}>Kiswahili</button></div></div>

      <div className="card row between"><b>🌗 Appearance</b>
        <div className="seg" role="group">{[['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => <button key={k} className={theme === k ? 'on' : ''} onClick={() => setTheme(k)}>{l}</button>)}</div></div>

      <PushCard />

      <FingerprintCard />

      <div className="card">
        <div className="row between"><b>📡 Share my location</b><button className={'switch ' + (user.locationConsent ? 'on' : '')} role="switch" aria-checked={!!user.locationConsent} aria-label="Share my location while the app is open" onClick={() => consent(!user.locationConsent)}><i /></button></div>
        <div className="row between" style={{ marginTop: 10 }}><b>📣 Offers &amp; promotions</b><button className={'switch ' + (user.marketingOptIn ? 'on' : '')} role="switch" aria-checked={!!user.marketingOptIn} aria-label="Receive offers and promotions" onClick={async () => { try { const on = !user.marketingOptIn; await api.patch('/me/consent', { marketing: { optIn: on, channels: { sms: on, push: on } } }); await refresh(); toast(on ? 'Offers on' : 'Offers off', 'ok') } catch (e) { toast(e.message, 'err') } }}><i /></button></div>
        <p className="muted small">While on, your position is sent while the app is open to show nearby shops and help riders find you. Turning it off erases your last saved position.</p>
      </div>

      <div className="card"><b>📲 {t('install')}</b>
        {installed ? <p className="muted small">Installed ✔</p> : canInstall ? <button className="btn full" style={{ marginTop: 8 }} onClick={prompt}>Add to home screen</button>
          : <p className="muted small">On Android Chrome: menu ⋮ → “Add to Home screen”. On iPhone Safari: Share → “Add to Home Screen”.</p>}</div>

      <div className="card help-links"><b style={{ width: "100%" }}>❓ {t("help")}</b>
        <Link className="linkbtn" to="/how-it-works">▶ {t('howItWorks')} (slides)</Link><Link className="linkbtn" to="/page/how-to-use">Written guide</Link><Link className="linkbtn" to="/page/faq">FAQ</Link><Link className="linkbtn" to="/me/support">Support tickets</Link>
        <Link className="linkbtn" to="/page/terms-of-service">Terms of Service</Link><Link className="linkbtn" to="/page/privacy-policy">Privacy Policy</Link><Link className="linkbtn" to="/page/refund-and-cancellation">Refunds & cancellation</Link><Link className="linkbtn" to="/page">All pages</Link></div>

      <div className="card">{pw ? (
        <form className="stack" onSubmit={changePw}><b>Change password</b>
          <input type="password" placeholder="Current password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required />
          <NewPassword label="New password" value={pw.next} again={pw.again || ''} onChange={(v) => setPw((x) => ({ ...x, next: v }))} onAgain={(v) => setPw((x) => ({ ...x, again: v }))} />
          {pw.err && <p className="err small" role="alert">{pw.err}</p>}<div className="row gap8"><button className="btn grow">Change</button><button type="button" className="btn ghost" onClick={() => setPw(null)}>Cancel</button></div></form>
      ) : <button className="linkbtn" onClick={() => setPw({ current: '', next: '' })}>🔑 Change password</button>}</div>

      <button className="btn ghost full" onClick={() => { signOut(); nav('/') }}>{t('signOut')}</button>
      <button className="linkbtn center" onClick={delAccount}>Request account deletion</button>
    </div>
  )
}
