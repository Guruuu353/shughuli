import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { api } from '../api/client'
import { useSocketEvent } from '../api/hooks'
import { useAuth } from '../auth/AuthProvider'
import { PartnerCtx, usePartner } from './ctx'
import { ToastProvider, alertBeep, errMsg, store, unlockAudio, useInterval, useOnlineStatus, useToast } from './lib'
import { Loading, Switch, ErrorBox } from './ui'
import { Landing, StatusScreen, Wizard } from './Onboarding'
import { ItemsPage, LivePage, OrdersPage, PostsPage } from './ProviderConsole'
import { ActivePage, JobsPage, RiderProvider, useRider } from './RiderConsole'
import { EarningsPage, MorePage, NotifPanel, ProfilePage, ReviewsPage, StatsPage, SupportPage } from './Shared'
import { TYPES, isRiderType } from './forms'
import MarketingPage from './Marketing'
import './partner.css'
import ThemeButton from '../components/ThemeButton'

const PROVIDER_NAV = [['orders', '🔔', 'Orders'], ['items', '🏷️', 'Items'], ['posts', '📣', 'Posts'], ['earnings', '💰', 'Earnings'], ['marketing', '📢', 'Marketing'], ['live', '🎥', 'Go live'], ['reviews', '⭐', 'Reviews'], ['stats', '📊', 'Stats'], ['support', '💬', 'Support'], ['profile', '👤', 'Profile']]
const PROVIDER_BOTTOM = ['orders', 'items', 'posts', 'earnings']
const RIDER_NAV = [['jobs', '🏍️', 'Jobs'], ['active', '🧭', 'Active job'], ['earnings', '💰', 'Earnings'], ['stats', '📊', 'Stats'], ['reviews', '⭐', 'Reviews'], ['support', '💬', 'Support'], ['profile', '👤', 'Profile']]
const RIDER_BOTTOM = ['jobs', 'active', 'earnings']

export default function PartnerApp() {
  return <ToastProvider><Loader /></ToastProvider>
}

function Loader() {
  const [state, setState] = useState({ loading: true, provider: null, error: null })
  const load = useCallback(async () => {
    try { const p = await api.get('/provider/me'); setState({ loading: false, provider: p, error: null }) }
    catch (e) { setState((s) => ({ loading: false, provider: e.status === 403 ? null : s.provider, error: e.status === 403 ? null : e })) }
  }, [])
  useEffect(() => { load() }, [load])
  useInterval(() => { if (state.provider?.status === 'pending') load() }, 30000)
  useSocketEvent('notification', () => { if (state.provider && state.provider.status !== 'approved') load() })
  const v = useMemo(() => ({ provider: state.provider, reload: load }), [state.provider, load])
  if (state.loading) return <div className="pt-root"><Loading /></div>
  if (state.error && !state.provider) return <div className="pt-root"><div className="page"><ErrorBox error={state.error} onRetry={load} /></div></div>
  return <PartnerCtx.Provider value={v}><Router /></PartnerCtx.Provider>
}

function Router() {
  const { provider: p } = usePartner()
  const approved = p?.status === 'approved'
  if (!p || p.status === 'draft') return <Plain><Routes><Route path="apply/:type" element={<Wizard />} /><Route path="*" element={<Landing />} /></Routes></Plain>
  if (!approved) return <Plain><Routes><Route path="apply/:type" element={<Wizard />} /><Route path="profile" element={<ProfilePage />} /><Route path="support" element={<SupportPage />} /><Route path="*" element={<StatusScreen />} /></Routes></Plain>
  return isRiderType(p.type) ? <RiderProvider><Shell rider /></RiderProvider> : <Shell />
}

function Plain({ children }) {
  const online = useOnlineStatus()
  return <div className="pt-root pt-plain">{!online && <div className="pt-offline">You are offline - changes will not be saved</div>}<div className="pt-plain-in">{children}</div></div>
}

function Shell({ rider }) {
  const { provider: p, reload } = usePartner()
  const toast = useToast()
  const { notifs } = useAuth()
  const online = useOnlineStatus()
  const loc = useLocation()
  const [bell, setBell] = useState(false)
  const [sound, setSound] = useState(() => store.get('partner.sound', true))
  const [open, setOpen] = useState(p.acceptingOrders !== false)
  const [pending, setPending] = useState(p.pendingOrders || 0)
  const seen = useRef(new Set())
  const nav = rider ? RIDER_NAV : PROVIDER_NAV
  const bottom = (rider ? RIDER_BOTTOM : PROVIDER_BOTTOM)
  const home = rider ? 'jobs' : 'orders'
  const T = TYPES[p.type]
  const R = rider ? useRider() : null // eslint-disable-line react-hooks/rules-of-hooks

  const refreshPending = useCallback(() => { if (!rider) api.get('/provider/me').then((m) => { setPending(m.pendingOrders || 0); setOpen(m.acceptingOrders !== false) }).catch(() => {}) }, [rider])
  useEffect(() => { refreshPending() }, [refreshPending])
  useInterval(refreshPending, 45000)
  useSocketEvent('order:update', (b) => {
    if (rider) return
    refreshPending()
    if (b.status === 'placed' && b.providerStatus === 'pending' && !seen.current.has(b.id)) {
      seen.current.add(b.id)
      if (sound) alertBeep(); toast(`🔔 New order ${b.id}`)
    }
  })
  const setSnd = (v) => { setSound(v); store.set('partner.sound', v); if (v) { unlockAudio(); alertBeep(1) } }
  const toggleOpen = async (v) => {
    setOpen(v)
    try { await api.post('/provider/status', { open: v }); toast(v ? 'You are open for orders' : 'Orders paused - you are closed') } catch (e) { setOpen(!v); toast(errMsg(e), 'err') }
  }
  const links = nav.filter(([k]) => !bottom.includes(k)).map(([k, i, l]) => ['/partner/' + k, i, l])
  const badge = (k) => (k === 'orders' && pending > 0 ? pending : 0)
  return (
    <div className="pt-root" onClick={unlockAudio}>
      {!online && <div className="pt-offline" role="alert">📡 You are offline - reconnecting…</div>}
      <aside className="pt-side">
        <div className="pt-brand"><span className="pt-logo">S</span><div><b>Shughuli Partner</b><small>{T.emoji} {p.businessName}</small></div></div>
        <nav>{nav.map(([k, i, l]) => <NavLink key={k} to={'/partner/' + k} className={({ isActive }) => (isActive ? 'on' : '')}><span>{i}</span>{l}{badge(k) > 0 && <em className="count">{badge(k)}</em>}</NavLink>)}</nav>
        <NavLink to="/" className="pt-sidelink">← Customer app</NavLink>
      </aside>
      <div className="pt-main">
        <header className="pt-top">
          <div className="grow pt-who"><b>{p.businessName}</b><small>{T.label} · {p.tier}{p.verified ? ' · ✔ verified' : ''}</small></div>
          {!rider ? <label className="row gap8 pt-open"><span className={'pt-pill ' + (open ? 'green' : 'grey')}>{open ? 'Open' : 'Closed'}</span><Switch on={open} onChange={toggleOpen} label="Open for orders" /></label>
            : <span className={'pt-pill ' + (R?.online ? 'green' : 'grey')}>{R?.online ? '● Online' : 'Offline'}</span>}
          <ThemeButton />
          <button className="icon-btn" onClick={() => setSnd(!sound)} aria-pressed={sound} aria-label={sound ? 'Mute alerts' : 'Enable alert sound'} title="Alert sound">{sound ? '🔊' : '🔇'}</button>
          <button className="icon-btn pt-bell" onClick={() => setBell(true)} aria-label="Notifications">🔔{notifs.unread > 0 && <em className="count">{notifs.unread}</em>}</button>
        </header>
        <div className="pt-content" key={loc.pathname.split('/')[2]}>
          <Routes>
            <Route index element={<Navigate to={home} replace />} />
            {!rider && <><Route path="orders" element={<OrdersPage />} /><Route path="items" element={<ItemsPage />} /><Route path="posts" element={<PostsPage />} /><Route path="live" element={<LivePage />} /><Route path="marketing" element={<MarketingPage />} /></>}
            {rider && <><Route path="jobs" element={<JobsPage />} /><Route path="active" element={<ActivePage />} /></>}
            <Route path="earnings" element={<EarningsPage />} />
            <Route path="reviews" element={<ReviewsPage />} />
            <Route path="stats" element={<StatsPage />} />
            <Route path="support" element={<SupportPage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="apply/*" element={<Navigate to={home} replace />} />
            <Route path="more" element={<MorePage links={links} />} />
            <Route path="*" element={<Navigate to={home} replace />} />
          </Routes>
        </div>
      </div>
      <nav className="pt-bottom" aria-label="Main">
        {nav.filter(([k]) => bottom.includes(k)).map(([k, i, l]) => <NavLink key={k} to={'/partner/' + k} className={({ isActive }) => (isActive ? 'on' : '')}><span>{i}</span><small>{l}</small>{badge(k) > 0 && <em className="count">{badge(k)}</em>}</NavLink>)}
        <NavLink to="/partner/more" className={({ isActive }) => (isActive ? 'on' : '')}><span>☰</span><small>More</small></NavLink>
      </nav>
      {bell && <NotifPanel onClose={() => setBell(false)} />}
    </div>
  )
}
