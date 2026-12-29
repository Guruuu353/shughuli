import React, { useEffect, useState } from 'react'
import NewPassword, { passwordProblem } from '../components/NewPassword'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from './AuthProvider'
import { api } from '../api/client'
import { passkeySupported } from '../lib/passkey'

function Shell({ title, sub, children }) {
  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <Link to="/" className="auth-logo"><img src="/favicon.svg" alt="" width="44" height="44" /><b>Shughuli</b></Link>
        <h1 className="h1">{title}</h1>
        {sub && <p className="muted">{sub}</p>}
        {children}
      </div>
    </div>
  )
}
const Field = ({ label, error, ...p }) => (
  <label className="field"><span>{label}</span><input {...p} />{error && <small className="err">{error}</small>}</label>
)

export function Login() {
  const { login, otpLogin, passkeyLogin } = useAuth()
  const [finger, setFinger] = useState(false)
  useEffect(() => { passkeySupported().then(setFinger) }, [])
  const [sp] = useSearchParams()
  const nav = useNavigate()
  const nextParam = sp.get('next')
  const next = nextParam || '/'
  const home = (u) => nextParam || (u?.roles?.includes('admin') ? '/admin' : '/')
  const [mode, setMode] = useState('password')
  const [f, setF] = useState({ phone: '', password: '', code: '' })
  const [sent, setSent] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const run = async (fn) => { setErr(''); setBusy(true); try { await fn() } catch (e) { setErr(e.message) } finally { setBusy(false) } }
  const submit = (e) => { e.preventDefault(); run(async () => {
    if (mode === 'password') { const u = await login(f.phone, f.password); try { sessionStorage.setItem('shughuli.offerfp', '1') } catch { /* private mode */ } nav(home(u), { replace: true }) }
    else if (!sent) { const r = await api.post('/auth/otp/request', { phone: f.phone, purpose: 'login' }); setSent(r) }
    else { const u = await otpLogin(f.phone, f.code); nav(home(u), { replace: true }) }
  }) }

  return (
    <Shell title="Karibu back 👋" sub="Sign in with your phone number.">
      <form onSubmit={submit} className="stack">
        <Field label="Phone number" inputMode="tel" autoComplete="tel" placeholder="07XX XXX XXX" value={f.phone} onChange={set('phone')} required />
        {mode === 'password' && <Field label="Password" type="password" autoComplete="current-password" value={f.password} onChange={set('password')} required />}
        {mode === 'otp' && sent && <Field label="6-digit code (SMS)" inputMode="numeric" maxLength={6} value={f.code} onChange={set('code')} required />}
        {sent?.devCode && <div className="pill-note">Dev mode code: <b>{sent.devCode}</b></div>}
        {err && <div className="err-box">{err}</div>}
        <button className="btn full" disabled={busy}>{busy ? 'Please wait…' : mode === 'otp' && !sent ? 'Send me a code' : 'Sign in'}</button>
      </form>
      {finger && <button type="button" className="btn ghost full" style={{ marginTop: 10 }} disabled={busy} onClick={() => run(async () => { const u = await passkeyLogin(); nav(home(u), { replace: true }) })}>👆 Sign in with fingerprint</button>}
      <div className="row between small" style={{ marginTop: 12 }}>
        <button className="linkbtn" onClick={() => { setMode(mode === 'password' ? 'otp' : 'password'); setSent(null) }}>{mode === 'password' ? 'Use SMS code instead' : 'Use password instead'}</button>
        <Link to="/forgot">Forgot password?</Link>
      </div>
      <p className="center small muted" style={{ marginTop: 18 }}>New here? <Link to={`/register?next=${encodeURIComponent(next)}`}>Create an account</Link></p>
    </Shell>
  )
}

export function Register() {
  const { register } = useAuth()
  const [sp] = useSearchParams()
  const nav = useNavigate()
  const [f, setF] = useState({ name: '', phone: '', email: '', password: '', referral: sp.get('ref') || '' })
  const [agree, setAgree] = useState(false)
  const [again, setAgain] = useState('')
  const [mkt, setMkt] = useState(false)
  const [err, setErr] = useState('')
  const [fields, setFields] = useState({})
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setFields({})
    const bad = passwordProblem(f.password, again)
    if (bad) return setFields({ password: bad })
    if (!agree) return setErr('Please accept the Terms and Privacy Policy to continue.')
    setBusy(true)
    try {
      await register({ ...f, email: f.email || undefined, referral: f.referral || undefined, consents: ['terms-of-service', 'privacy-policy'], marketing: { optIn: mkt, channels: { sms: mkt, push: mkt } } })
      nav(sp.get('next') || '/', { replace: true })
    } catch (e2) { setErr(e2.message); setFields(e2.fields || {}) } finally { setBusy(false) }
  }
  return (
    <Shell title="Create your account" sub="One account for ordering, and later for earning as a provider or rider.">
      <form onSubmit={submit} className="stack">
        <Field label="Full name" autoComplete="name" value={f.name} onChange={set('name')} error={fields.name} required />
        <Field label="Phone number (M-Pesa)" inputMode="tel" autoComplete="tel" placeholder="07XX XXX XXX" value={f.phone} onChange={set('phone')} error={fields.phone} required />
        <Field label="Email (optional)" type="email" autoComplete="email" value={f.email} onChange={set('email')} error={fields.email} />
        <NewPassword value={f.password} again={again} onChange={(v) => setF((x) => ({ ...x, password: v }))} onAgain={setAgain} error={fields.password} />
        <Field label="Referral code (optional)" value={f.referral} onChange={set('referral')} />
        <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          <span>I agree to the <Link to="/page/terms-of-service" target="_blank">Terms</Link> and <Link to="/page/privacy-policy" target="_blank">Privacy Policy</Link>.</span></label>
        <label className="check"><input type="checkbox" checked={mkt} onChange={(e) => setMkt(e.target.checked)} />
          <span>Send me offers and promotions (optional). You can opt out any time in Me → Privacy.</span></label>
        {err && <div className="err-box">{err}</div>}
        <button className="btn full" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
      </form>
      <p className="center small muted" style={{ marginTop: 18 }}>Already registered? <Link to="/login">Sign in</Link></p>
    </Shell>
  )
}

export function Forgot() {
  const nav = useNavigate()
  const [f, setF] = useState({ phone: '', code: '', password: '' })
  const [again, setAgain] = useState('')
  const [sent, setSent] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      if (!sent) setSent(await api.post('/auth/otp/request', { phone: f.phone, purpose: 'reset' }))
      else { const bad = passwordProblem(f.password, again); if (bad) throw new Error(bad); await api.post('/auth/password/reset', f); nav('/login', { replace: true }) }
    } catch (e2) { setErr(e2.message) } finally { setBusy(false) }
  }
  return (
    <Shell title="Reset password" sub="We’ll text a code to your phone.">
      <form onSubmit={submit} className="stack">
        <Field label="Phone number" inputMode="tel" value={f.phone} onChange={set('phone')} required />
        {sent && <><Field label="6-digit code" inputMode="numeric" maxLength={6} value={f.code} onChange={set('code')} required />
          <NewPassword label="New password" value={f.password} again={again} onChange={(v) => setF((x) => ({ ...x, password: v }))} onAgain={setAgain} /></>}
        {sent?.devCode && <div className="pill-note">Dev mode code: <b>{sent.devCode}</b></div>}
        {err && <div className="err-box">{err}</div>}
        <button className="btn full" disabled={busy}>{sent ? 'Set new password' : 'Send code'}</button>
      </form>
      <p className="center small" style={{ marginTop: 18 }}><Link to="/login">Back to sign in</Link></p>
    </Shell>
  )
}
