import React, { useCallback, useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import { useAuth, useConfig } from '../auth/AuthProvider'
import { useInstall, useOnline } from '../lib/hooks'
import { useMyOrders } from '../lib/useOrders'
import { api } from '../api/client'
import { money } from '../lib/geo'
import { APP } from '../config/app'
import { Sheet, Toasts } from '../components/ui'
import LocationSheet from '../components/LocationSheet'
import Logo from '../components/Logo'
import ThemeButton from '../components/ThemeButton'
import { FingerprintOffer } from '../components/Fingerprint'
import Home from '../pages/Home'
import Explore from '../pages/Explore'
import Products from '../pages/Products'
import Feed from '../pages/Feed'
import { LiveList, LiveView } from '../pages/Live'
import Orders from '../pages/Orders'
import Me from '../pages/Me'
import { Addresses, Support, SupportThread, Notifications } from '../pages/Account'
import ProviderPage from '../pages/ProviderPage'
import Order from '../pages/Order'
import Track from '../pages/Track'
import Stations from '../pages/Stations'
import Wallet from '../pages/Wallet'
import HowItWorks, { Deck } from '../pages/HowItWorks'
import { PageView, PageIndex } from '../auth/PageView'

const TABS = [['/', 'home', '🏠'], ['/explore', 'explore', '🧭'], ['/feed', 'feed', '🎬'], ['/orders', 'orders', '🧾'], ['/me', 'me', '👤']]

// Pages that need an account redirect to /login?next=…
function Auth({ children }) {
  const { user, ready } = useAuth()
  const loc = useLocation()
  if (!ready) return <div className="splash"><div className="spinner" /></div>
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />
  return children
}

export function ConsentSheet({ onClose }) {
  const { refresh } = useAuth()
  const { locate, toast } = useStore()
  const [busy, setBusy] = useState(false)
  const allow = async () => {
    setBusy(true)
    try {
      await api.patch('/me/consent', { location: true })
      await refresh()
      try { await locate() } catch (e) { toast(e.message) }
      toast('Location sharing is on. You can turn it off in Me.', 'ok')
      onClose()
    } catch (e) { toast(e.message, 'err'); setBusy(false) }
  }
  return (
    <Sheet title="Use your location?" onClose={onClose}>
      <p>Share your location while the app is open so we can show the nearest shops and help riders find you. We only save it while you have this switched on, and you can turn it off any time in <b>Me</b>.</p>
      <button className="btn full" onClick={allow} disabled={busy}>{busy ? 'Please wait…' : 'Yes, share my location'}</button>
      <button className="btn ghost full" onClick={onClose}>Not now</button>
      <p className="muted small">See our <Link to="/page/privacy-policy">Privacy Policy</Link>.</p>
    </Sheet>
  )
}

// While the app is open and the user agreed, report the position every minute.
function LocationReporter() {
  const { user } = useAuth()
  const { locate } = useStore()
  useEffect(() => {
    if (!user?.locationConsent) return
    let stop = false
    const send = async () => {
      try { const g = await locate({ silent: true }); if (!stop) await api.post('/me/location', { lat: g.lat, lng: g.lng, accuracy: Math.min(Math.round(g.accuracy || 0), 100000) }) } catch { /* denied or offline */ }
    }
    send()
    const iv = setInterval(() => { if (document.visibilityState === 'visible') send() }, 60000)
    return () => { stop = true; clearInterval(iv) }
  }, [user?.id, user?.locationConsent]) // eslint-disable-line
  return null
}

function Welcome() {
  const { prefs, set } = useStore()
  const { pathname } = useLocation()
  if (prefs.welcomed || pathname !== '/') return null
  const done = () => set({ welcomed: true })
  return (
    <Sheet title="Welcome to Shughuli" onClose={done}>
      <Deck role="customer" compact onDone={done} onSkip={done} />
      <div className="row between"><Link className="linkbtn" to="/how-it-works" onClick={done}>Providers & riders: how it works</Link></div>
    </Sheet>
  )
}

export default function CustomerApp() {
  const { t, area, gps, lang } = useStore()
  const { user, notifs } = useAuth()
  const cfg = useConfig()
  const { pathname } = useLocation()
  const nav = useNavigate()
  const online = useOnline()
  const { canInstall, prompt } = useInstall()
  const [pickLoc, setPickLoc] = useState(false)
  const [consent, setConsent] = useState(false)
  const [q, setQ] = useState('')
  const [scrolled, setScrolled] = useState(false)
  const [sOpen, setSOpen] = useState(false)
  useEffect(() => { const f = () => setScrolled(window.scrollY > 24); f(); window.addEventListener('scroll', f, { passive: true }); return () => window.removeEventListener('scroll', f) }, [])
  const { data: active } = useMyOrders('active')
  const nActive = (active || []).length
  const hideNav = pathname.startsWith('/order/') || pathname.startsWith('/live/')
  const immersive = pathname === '/feed' || pathname.startsWith('/live/')
  const askConsent = useCallback(() => { if (user && !user.locationConsent) setConsent(true) }, [user])
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  useEffect(() => { document.documentElement.lang = lang }, [lang])

  const side = [
    ['/', '🏠', t('home'), true], ['/explore', '🧭', t('explore')], ['/feed', '🎬', t('feed')], ['/live', '🔴', t('live')],
    ['/orders', '🧾', t('orders')], ['/stations', '🏪', t('stations')], ['/wallet', '👛', t('wallet')], ['/me', '👤', t('me')],
  ]
  return (
    <div className={'app' + (immersive ? ' immersive' : '')}>
      <a className="skip" href="#main">Skip to content</a>
      <LocationReporter />
      <aside className="side">
        <Link to="/" className="brand"><Logo /><div><b>{APP.name}</b><small>{APP.city}</small></div></Link>
        <nav aria-label="Main">
          {side.map(([to, e, l, end]) => (
            <NavLink key={to} to={to} end={!!end} className={({ isActive }) => (isActive ? 'on' : '')}>
              <span aria-hidden="true">{e}</span>{l}{to === '/orders' && nActive > 0 && <i className="count">{nActive}</i>}
            </NavLink>
          ))}
        </nav>
        <div className="grow" />
        {canInstall && <button className="btn ghost full" onClick={prompt}>📲 {t('install')}</button>}
        {user?.roles?.includes('admin') && <Link className="btn ghost full" to="/admin">🛠️ Admin console</Link>}
        <Link className="btn ghost full" to="/partner">💼 {user?.roles?.some((r) => r === 'provider' || r === 'rider') ? 'Partner dashboard' : t('becomePartner')}</Link>
        <button className="btn full" onClick={() => nav('/explore')}>＋ {t('book')}</button>
      </aside>

      <div className="main-col">
        {!online && <div className="offline" role="status">You are offline. Showing what we have; actions will fail until you reconnect.</div>}
        <header className={'topbar ' + (scrolled ? 'condensed' : '')}>
          <Link to="/" className="tb-logo" aria-label={`${APP.name} home`}><Logo /><b>{APP.name}</b></Link>
          <button className="chipbtn tb-area" onClick={() => setPickLoc(true)} aria-label="Change area">📍 <span>{gps ? 'My location' : area.name}</span> ▾</button>
          <form className={'search tb-search ' + (sOpen ? 'open' : '')} role="search" onSubmit={(e) => { e.preventDefault(); setSOpen(false); nav(`/explore?q=${encodeURIComponent(q)}`) }}>
            <span aria-hidden="true">🔎</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} aria-label="Search" />
          </form>
          <ThemeButton />
          <button className="chipbtn tb-sbtn" onClick={() => setSOpen(!sOpen)} aria-label="Search" aria-expanded={sOpen}>🔎</button>
          {user ? (
            <>
              <Link to="/notifications" className="chipbtn tb-bell" aria-label={`Notifications, ${notifs.unread} unread`}>🔔{notifs.unread > 0 && <i className="count">{notifs.unread}</i>}</Link>
              <Link to="/wallet" className="chipbtn tb-wallet">👛 {money(user.walletBalance)}</Link>
              <Link to="/me" className="chipbtn tb-me" aria-label="Profile">👤<span> {user.name.split(' ')[0]}</span></Link>
            </>
          ) : <Link to={`/login?next=${encodeURIComponent(pathname)}`} className="chipbtn">{t('signIn')}</Link>}
        </header>
        {cfg?.app?.maintenance?.enabled && <div className="err-box" role="status" style={{ margin: 8 }}>🛠️ {cfg.app.maintenance.message}</div>}
        <main id="main">
          <Routes>
            <Route path="/" element={<Home onPickLoc={() => setPickLoc(true)} askConsent={() => setConsent(true)} />} />
            <Route path="/products" element={<Products />} />
            <Route path="/explore" element={<Explore askConsent={askConsent} />} />
            <Route path="/feed" element={<Feed />} />
            <Route path="/live" element={<LiveList />} />
            <Route path="/live/:id" element={<LiveView />} />
            <Route path="/p/:id" element={<ProviderPage />} />
            <Route path="/stations" element={<Stations />} />
            <Route path="/how-it-works" element={<HowItWorks />} />
            <Route path="/page" element={<PageIndex />} />
            <Route path="/page/:slug" element={<PageView />} />
            <Route path="/orders" element={<Auth><Orders /></Auth>} />
            <Route path="/order/:catId" element={<Auth><Order /></Auth>} />
            <Route path="/track/:id" element={<Auth><Track /></Auth>} />
            <Route path="/wallet" element={<Auth><Wallet /></Auth>} />
            <Route path="/notifications" element={<Auth><Notifications /></Auth>} />
            <Route path="/me" element={<Auth><Me askConsent={() => setConsent(true)} /></Auth>} />
            <Route path="/me/addresses" element={<Auth><Addresses /></Auth>} />
            <Route path="/me/support" element={<Auth><Support /></Auth>} />
            <Route path="/me/support/:id" element={<Auth><SupportThread /></Auth>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>

      {!hideNav && (
        <nav className="bottom" aria-label="Main">
          {TABS.map(([to, k, e]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'on' : '')}>
              <span aria-hidden="true">{e}{to === '/orders' && nActive > 0 && <i className="dot-badge" />}{to === '/me' && notifs.unread > 0 && <i className="dot-badge" />}</span><small>{t(k)}</small>
            </NavLink>
          ))}
        </nav>
      )}
      {pickLoc && <LocationSheet onClose={() => setPickLoc(false)} onAskConsent={askConsent} />}
      {consent && <ConsentSheet onClose={() => setConsent(false)} />}
      <Welcome />
      {user && <FingerprintOffer />}
      <Toasts />
    </div>
  )
}
