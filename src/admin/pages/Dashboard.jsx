import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useApi, useSocketEvent } from '../../api/hooks'
import { BarChart, Card, Donut, Empty, ErrorBox, Legend, LineChart, Loading, Page, Seg, StatCard, Status, daysAgo, isoDay, kes, num, dt, ago, LocalTable } from '../ui'

const fillDays = (byDay, from, to) => {
  const m = new Map(byDay.map((d) => [d.day, d])), out = []
  for (let t = new Date(from + 'T00:00:00Z').getTime(); t <= new Date(to + 'T00:00:00Z').getTime(); t += 86400000) { const k = new Date(t).toISOString().slice(0, 10); out.push(m.get(k) || { day: k, orders: 0, gmv: 0, revenue: 0 }) }
  return out
}

export default function Dashboard() {
  const nav = useNavigate()
  const [days, setDays] = useState(30)
  const [metric, setMetric] = useState('orders')
  const from = daysAgo(days - 1), to = isoDay(Date.now())
  const stats = useApi('/admin/stats', { from, to }, { deps: [days] })
  const recent = useApi('/admin/orders', { limit: 8 })
  const [stamp, setStamp] = useState(Date.now())
  // live refresh: admin room events trigger a (debounced) reload
  const t = useRef(null)
  const bump = () => { clearTimeout(t.current); t.current = setTimeout(() => { stats.reload(); recent.reload(); setStamp(Date.now()) }, 800) }
  useEffect(() => () => clearTimeout(t.current), [])
  useSocketEvent('order:update', bump); useSocketEvent('provider:applied', bump); useSocketEvent('payout:requested', bump); useSocketEvent('rider:online', bump)
  useEffect(() => { const i = setInterval(bump, 60000); return () => clearInterval(i) }) // eslint-disable-line react-hooks/exhaustive-deps

  const s = stats.data
  const series = useMemo(() => (s ? fillDays(s.byDay, from, to) : []), [s]) // eslint-disable-line react-hooks/exhaustive-deps
  const labels = series.map((d) => d.day.slice(5))
  const alerts = s ? [
    s.pendingProviders > 0 && ['🏪', `${s.pendingProviders} provider application${s.pendingProviders > 1 ? 's' : ''} awaiting review`, '/admin/providers?tab=pending'],
    s.pendingPayouts > 0 && ['💸', `${s.pendingPayouts} payout request${s.pendingPayouts > 1 ? 's' : ''} to pay`, '/admin/payments?tab=payouts'],
    s.openPostReports > 0 && ['🚩', `${s.openPostReports} reported post${s.openPostReports > 1 ? 's' : ''}/comments to moderate`, '/admin/marketing?tab=reports'],
    s.openTickets > 0 && ['🎧', `${s.openTickets} open support ticket${s.openTickets > 1 ? 's' : ''}`, '/admin/support'],
  ].filter(Boolean) : []
  const cols = [
    { key: 'id', label: 'Order', render: (o) => <span className="mono b">{o.id}</span> },
    { key: 'customerName', label: 'Customer' },
    { key: 'categoryId', label: 'Category' },
    { key: 'total', label: 'Total', align: 'r', render: (o) => kes(o.total) },
    { key: 'status', label: 'Status', render: (o) => <Status s={o.status} /> },
    { key: 'createdAt', label: 'Placed', render: (o) => ago(o.createdAt) },
  ]
  return (
    <Page title="Dashboard" sub={`Last ${days} days · updated ${new Date(stamp).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}`}
      actions={<Seg options={[[7, '7 days'], [30, '30 days'], [90, '90 days']]} value={days} onChange={setDays} />}>
      {stats.error && !s ? <ErrorBox error={stats.error} onRetry={stats.reload} /> : !s ? <Loading /> : <>
        <div className="a-grid a-g4">
          <StatCard icon="🧾" label="Orders" value={num(s.orders)} sub={`${s.delivered} delivered · ${s.cancelled} cancelled`} />
          <StatCard icon="💰" label="GMV" value={kes(s.gmv)} sub="Gross order value" />
          <StatCard icon="🏦" label="Revenue (commission)" value={kes(s.revenue)} sub={`Riders ${kes(s.riderEarnings)} · providers ${kes(s.providerEarnings)}`} />
          <StatCard icon="👥" label="Active customers" value={num(s.activeCustomers)} sub={`${num(s.newUsers)} new · ${num(s.totalUsers)} total users`} />
          <StatCard icon="🏍️" label="Online riders" value={num(s.ridersOnline)} sub={`${s.activeRiders} active in period`} to="/admin/map" />
          <StatCard icon="✅" label="Pending approvals" value={num(s.pendingProviders)} tone={s.pendingProviders ? 'warn' : ''} to="/admin/providers?tab=pending" sub={`${s.approvedProviders} approved providers`} />
          <StatCard icon="🎧" label="Open tickets" value={num(s.openTickets)} tone={s.openTickets ? 'warn' : ''} to="/admin/support" sub={`${s.liveNow} live stream${s.liveNow === 1 ? '' : 's'} now`} />
          <StatCard icon="💸" label="Payouts waiting" value={num(s.pendingPayouts)} tone={s.pendingPayouts ? 'warn' : ''} to="/admin/payments?tab=payouts" sub={`${s.openPostReports} open post reports`} />
        </div>
        <div className="a-grid a-g21">
          <Card title="Orders per day" actions={<Seg options={[['orders', 'Orders'], ['gmv', 'GMV'], ['revenue', 'Revenue']]} value={metric} onChange={setMetric} />}>
            {series.length ? <LineChart labels={labels} series={[{ name: metric === 'orders' ? 'Orders' : metric === 'gmv' ? 'GMV (KES)' : 'Revenue (KES)', values: series.map((d) => Number(d[metric])), fmt: metric === 'orders' ? num : kes }]} label={`Daily ${metric}`} /> : <Empty title="No orders in this period" />}
          </Card>
          <Card title="Needs attention">
            {alerts.length ? <div className="a-stack">{alerts.map(([ic, txt, to]) => <Link key={to} to={to} className="a-row" style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--amberl)', color: 'var(--amberi)', fontWeight: 600 }}><span aria-hidden>{ic}</span><span className="a-grow">{txt}</span><span>→</span></Link>)}</div> : <Empty icon="🎉" title="All clear">No approvals, payouts, reports or tickets are waiting.</Empty>}
          </Card>
        </div>
        <div className="a-grid a-g2">
          <Card title="GMV by category"><Donut items={s.byCategory.map((c) => ({ label: `${c.emoji || ''} ${c.name}`, value: c.gmv }))} fmt={kes} center={kes(s.gmv).replace('KES ', '')} label="GMV by category" /></Card>
          <Card title="Orders and revenue by category">
            {s.byCategory.length ? <><BarChart labels={s.byCategory.map((c) => c.name.split(/[ &]/)[0])} series={[{ name: 'Orders', values: s.byCategory.map((c) => c.orders) }]} label="Orders by category" /><Legend items={[{ name: 'Orders' }]} /></> : <Empty title="No data" />}
          </Card>
        </div>
        <Card title="Recent orders" actions={<Link className="a-btn sec sm" to="/admin/orders">All orders</Link>} pad={false}>
          {recent.loading && !recent.data ? <Loading /> : recent.error ? <ErrorBox error={recent.error} onRetry={recent.reload} /> : (
            <LocalTable columns={cols} rows={recent.data.items} pageSize={8} onRow={(o) => nav('/admin/orders?id=' + o.id)} />)}
        </Card>
      </>}
    </Page>
  )
}
