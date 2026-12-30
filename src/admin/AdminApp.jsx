import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import './admin.css'
import ThemeButton from '../components/ThemeButton'
import Featured from './pages/Featured'
import { api } from '../api/client'
import { useSocketEvent } from '../api/hooks'
import { getSocket } from '../api/socket'
import { useAuth } from '../auth/AuthProvider'
import { BadgeCtx, CrumbCtx, UiProvider, useToast, ago, initials, human } from './ui'
import Dashboard from './pages/Dashboard'
import LiveMap from './pages/LiveMap'
import Users from './pages/Users'
import Providers from './pages/Providers'
import Orders from './pages/Orders'
import Payments from './pages/Payments'
import Leads from './pages/Leads'
import Reports from './pages/Reports'
import Promotions from './pages/Promotions'
import MarketingStudio from './pages/Marketing'
import Broadcasts from './pages/Broadcasts'
import { Banners, Moderation, Tickets, Settings, Pages, Audit } from './pages2'
import Points from './pages/Points'

const NAV = [
  ['Overview', [['/admin', 'Dashboard', '📊', null, true], ['/admin/map', 'Live map', '🗺️'], ['/admin/points', 'Shughuli Points', '📮']]],
  ['People', [['/admin/users', 'Users', '👥'], ['/admin/providers', 'Providers & riders', '🏪', 'pendingProviders'], ['/admin/leads', 'Partner leads', '🤝']]],
  ['Operations', [['/admin/orders', 'Orders', '🧾'], ['/admin/payments', 'Payments', '💳', 'pendingPayouts'], ['/admin/tickets', 'Tickets', '🎧', 'openTickets']]],
  ['Growth', [['/admin/reports', 'Reports', '📈'], ['/admin/banners', 'Banners', '🖼️'], ['/admin/featured', 'Featured products', '⭐'], ['/admin/promotions', 'Promotions', '📢'], ['/admin/marketing', 'Marketing studio', '🎨'], ['/admin/broadcasts', 'Broadcasts', '📨'], ['/admin/moderation', 'Feed moderation', '🛡️', 'openPostReports']]],
  ['System', [['/admin/pages', 'Pages CMS', '📝'], ['/admin/settings', 'Settings', '⚙️'], ['/admin/audit', 'Audit logs', '📜']]],
]
const TITLES = { points: 'Shughuli Points', map: 'Live map', users: 'Users', providers: 'Providers & riders', leads: 'Partner leads', orders: 'Orders', payments: 'Payments', reports: 'Reports', banners: 'Banners', featured: 'Featured products', promotions: 'Promotions', marketing: 'Marketing studio', broadcasts: 'Broadcasts', moderation: 'Feed moderation', tickets: 'Tickets', settings: 'Settings', pages: 'Pages CMS', audit: 'Audit logs' }

function GlobalSearch() {
  const nav = useNavigate()
  const [q, setQ] = useState(''), [res, setRes] = useState(null), [open, setOpen] = useState(false)
  const box = useRef(null)
  useEffect(() => {
    const s = q.trim()
    if (s.length < 2) { setRes(null); return }
    const t = setTimeout(async () => {
      const get = (p) => api.get(p, { q: s, limit: 5 }).then((r) => r.items).catch(() => [])
      const [users, providers, orders] = await Promise.all([get('/admin/users'), get('/admin/providers'), get('/admin/orders')])
      setRes({ users, providers, orders }); setOpen(true)
    }, 300)
    return () => clearTimeout(t)
  }, [q])
  useEffect(() => { const f = (e) => box.current && !box.current.contains(e.target) && setOpen(false); document.addEventListener('mousedown', f); return () => document.removeEventListener('mousedown', f) }, [])
  const go = (to) => { setOpen(false); setQ(''); nav(to) }
  const none = res && !res.users.length && !res.providers.length && !res.orders.length
  return (
    <div className="a-gsearch" ref={box}>
      <span className="ic" aria-hidden>🔎</span>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => res && setOpen(true)} placeholder="Search users, providers, orders…" aria-label="Global search" />
      {open && res && (
        <div className="a-gres">
          {none && <div className="mut" style={{ padding: 12 }}>No matches for “{q}”.</div>}
          {res.users.length > 0 && <h4>Users</h4>}
          {res.users.map((u) => <button key={u.id} onClick={() => go('/admin/users?id=' + u.id)}><span>{u.name}</span><span className="mut">{u.phone}</span></button>)}
          {res.providers.length > 0 && <h4>Providers</h4>}
          {res.providers.map((p) => <button key={p.id} onClick={() => go('/admin/providers?id=' + p.id)}><span>{p.businessName}</span><span className="mut">{p.type} · {p.status}</span></button>)}
          {res.orders.length > 0 && <h4>Orders</h4>}
          {res.orders.map((o) => <button key={o.id} onClick={() => go('/admin/orders?id=' + o.id)}><span className="mono">{o.id}</span><span className="mut">{o.customerName} · {o.status}</span></button>)}
        </div>
      )}
    </div>
  )
}

function Bell() {
  const { notifs, markNotifsRead } = useAuth()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  useEffect(() => { const f = (e) => box.current && !box.current.contains(e.target) && setOpen(false); document.addEventListener('mousedown', f); return () => document.removeEventListener('mousedown', f) }, [])
  const target = (n) => { const d = n.data || {}; return d.providerId ? '/admin/providers?id=' + d.providerId : d.orderId ? '/admin/orders?id=' + d.orderId : d.payoutId ? '/admin/payments?tab=payouts' : d.ticketId ? '/admin/tickets?id=' + d.ticketId : null }
  return (
    <div style={{ position: 'relative' }} ref={box}>
      <button className="a-iconbtn" aria-label={`Notifications${notifs.unread ? `, ${notifs.unread} unread` : ''}`} aria-expanded={open} onClick={() => { setOpen(!open) }}>🔔{notifs.unread > 0 && <span className="dot">{notifs.unread > 99 ? '99+' : notifs.unread}</span>}</button>
      {open && (
        <div className="a-pop">
          <header><span>Notifications</span>{notifs.unread > 0 && <button className="a-btn ghost sm" onClick={markNotifsRead}>Mark all read</button>}</header>
          <div style={{ maxHeight: 380, overflow: 'auto' }}>
            {!notifs.items.length && <div className="a-state">You are all caught up.</div>}
            {notifs.items.map((n) => { const t = target(n); return (
              <div key={n.id} className={'it' + (n.read ? '' : ' unread')} style={t ? { cursor: 'pointer' } : null} onClick={() => { if (t) { setOpen(false); nav(t) } }}>
                <b className="sm">{n.title}</b><div className="sm mut">{n.body}</div><div className="xs mut">{ago(n.createdAt)}</div>
              </div>) })}
          </div>
        </div>
      )}
    </div>
  )
}

function Shell() {
  const { user, signOut } = useAuth()
  const toast = useToast()
  const loc = useLocation()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const [stats, setStats] = useState(null)
  const [label, setLabel] = useState(null)
  const [online, setOnline] = useState(false)
  const reload = useCallback(() => api.get('/admin/stats').then(setStats).catch(() => {}), [])
  useEffect(() => { reload(); const t = setInterval(reload, 60000); return () => clearInterval(t) }, [reload])
  useEffect(() => { setOpen(false) }, [loc.pathname])
  useEffect(() => {
    const s = getSocket(); setOnline(s.connected)
    const on = () => setOnline(true), off = () => setOnline(false)
    s.on('connect', on); s.on('disconnect', off)
    return () => { s.off('connect', on); s.off('disconnect', off) }
  }, [])
  useSocketEvent('provider:applied', (e) => { toast.info(`New application: ${e.name}`); reload() })
  useSocketEvent('payout:requested', (e) => { toast.info(`Payout requested: KES ${e.amount}`); reload() })

  const seg = loc.pathname.replace(/^\/admin\/?/, '').split('/')[0]
  const crumbs = [['Admin', '/admin']]
  if (seg) crumbs.push([TITLES[seg] || human(seg), '/admin/' + seg])
  return (
    <BadgeCtx.Provider value={{ stats, reload }}>
      <CrumbCtx.Provider value={{ label, set: setLabel }}>
        <div className={'a-shell' + (open ? ' open' : '')}>
          <aside className="a-side" aria-label="Admin navigation">
            <Link to="/admin" className="a-brand"><span className="lg">S</span><span><b>Shughuli</b><small>Admin console</small></span></Link>
            <nav className="a-nav">
              {NAV.map(([g, items]) => <React.Fragment key={g}><div className="grp">{g}</div>{items.map(([to, name, ic, badge, end]) => (
                <NavLink key={to} to={to} end={!!end}><span className="ic" aria-hidden>{ic}</span>{name}{badge && stats?.[badge] > 0 && <span className="cnt" aria-label={`${stats[badge]} waiting`}>{stats[badge]}</span>}</NavLink>))}</React.Fragment>)}
            </nav>
            <div className="foot"><Link to="/" style={{ color: 'inherit' }}>← Back to the app</Link></div>
          </aside>
          <div className="a-scrim" onClick={() => setOpen(false)} />
          <div className="a-main">
            <header className="a-top">
              <button className="a-iconbtn menu" aria-label="Open menu" onClick={() => setOpen(true)}>☰</button>
              <GlobalSearch />
              <div className="a-topr">
                <span className={'a-live' + (online ? ' on' : '')} title="Realtime connection"><i />{online ? 'Live' : 'Offline'}</span>
                <ThemeButton className="a-iconbtn" />
                <Bell />
                <div className="a-me"><span className="av">{initials(user?.name)}</span><span className="nm b sm">{user?.name}</span><button className="a-btn sec sm" onClick={() => { signOut(); nav('/login') }}>Sign out</button></div>
              </div>
            </header>
            <main className="a-content">
              <nav className="a-crumbs" aria-label="Breadcrumb">
                {crumbs.map(([n, to], i) => <React.Fragment key={to}>{i > 0 && <span>›</span>}{i === crumbs.length - 1 && !label ? <span className="cur">{n}</span> : <Link to={to}>{n}</Link>}</React.Fragment>)}
                {label && <><span>›</span><span className="cur">{label}</span></>}
              </nav>
              <Outlet />
            </main>
          </div>
        </div>
      </CrumbCtx.Provider>
    </BadgeCtx.Provider>
  )
}

export default function AdminApp() {
  return (
    <div className="adm">
      <UiProvider>
        <Routes>
          <Route element={<Shell />}>
            <Route index element={<Dashboard />} />
            <Route path="map" element={<LiveMap />} />
            <Route path="points" element={<Points />} />
            <Route path="users" element={<Users />} />
            <Route path="providers" element={<Providers />} />
            <Route path="leads" element={<Leads />} />
            <Route path="orders" element={<Orders />} />
            <Route path="payments" element={<Payments />} />
            <Route path="reports" element={<Reports />} />
            <Route path="banners" element={<Banners />} />
            <Route path="featured" element={<Featured />} /><Route path="promotions" element={<Promotions />} /><Route path="marketing" element={<MarketingStudio />} /><Route path="broadcasts" element={<Broadcasts />} />
            <Route path="moderation" element={<Moderation />} />
            <Route path="tickets" element={<Tickets />} />
            <Route path="settings" element={<Settings />} />
            <Route path="pages" element={<Pages />} />
            <Route path="audit" element={<Audit />} />
            <Route path="*" element={<div className="a-state"><div className="em">🧭</div><b>Page not found</b><Link to="/admin" className="a-btn sec sm">Back to dashboard</Link></div>} />
          </Route>
        </Routes>
      </UiProvider>
    </div>
  )
}
