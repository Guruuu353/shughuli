import React, { useMemo, useState } from 'react'
import { api } from '../../api/client'
import { useApi } from '../../api/hooks'
import { BarChart, Card, Donut, Empty, HBars, Legend, LineChart, LocalTable, Page, Seg, StatCard, Tabs, daysAgo, isoDay, kes, num, useToast, errText } from '../ui'

const PRESETS = [['today', 'Today'], ['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['month', 'This month'], ['custom', 'Custom']]
const KINDS = [['sales', 'Sales'], ['providers', 'Providers'], ['riders', 'Riders'], ['categories', 'Categories'], ['rider-ops', 'Rider ops & costs']]
const COLS = {
  sales: [['day', 'Day'], ['orders', 'Orders', 'n'], ['delivered', 'Delivered', 'n'], ['cancelled', 'Cancelled', 'n'], ['gmv', 'GMV', 'k'], ['commission', 'Commission', 'k'], ['riderEarnings', 'Rider earnings', 'k'], ['providerEarnings', 'Provider earnings', 'k']],
  providers: [['businessName', 'Provider'], ['type', 'Type'], ['tier', 'Tier'], ['orders', 'Orders', 'n'], ['delivered', 'Delivered', 'n'], ['sales', 'Sales', 'k'], ['earnings', 'Earnings', 'k'], ['ratingAvg', 'Rating', 'r']],
  riders: [['name', 'Rider'], ['type', 'Type'], ['jobs', 'Jobs', 'n'], ['delivered', 'Delivered', 'n'], ['earnings', 'Earnings', 'k'], ['km', 'Distance (km)', 'n'], ['ratingAvg', 'Rating', 'r']],
  'rider-ops': [['name', 'Rider'], ['trips', 'Trips', 'n'], ['km', 'Km', 'n'], ['hoursOnline', 'Hours online', 'n'], ['earnings', 'Earnings', 'k'], ['fuelCost', 'Fuel (est.)', 'k'], ['labourCost', 'Labour', 'k'], ['maintenanceCost', 'Maintenance', 'k'], ['netMargin', 'Net margin', 'k'], ['netPerTrip', 'Net / trip', 'k']],
  categories: [['name', 'Category'], ['orders', 'Orders', 'n'], ['delivered', 'Delivered', 'n'], ['gmv', 'GMV', 'k'], ['commission', 'Commission', 'k']],
}

export default function Reports() {
  const toast = useToast()
  const [kind, setKind] = useState('sales')
  const [preset, setPreset] = useState('30')
  const [cf, setCf] = useState(daysAgo(29)), [ct, setCt] = useState(isoDay(Date.now()))
  const today = isoDay(Date.now())
  const range = preset === 'today' ? [today, today] : preset === 'month' ? [today.slice(0, 8) + '01', today] : preset === 'custom' ? [cf, ct] : [daysAgo(Number(preset) - 1), today]
  const params = { from: range[0], to: range[1] }
  const r = useApi('/admin/reports/' + kind, params, { deps: [kind, preset, cf, ct] })
  const rows = r.data?.items || []
  const [busy, setBusy] = useState(false)
  const columns = COLS[kind].map(([key, label, t]) => ({ key, label, align: t ? 'r' : undefined, sort: true, render: (x) => (t === 'k' ? kes(x[key]) : t === 'r' ? (x[key] ? Number(x[key]).toFixed(1) : '-') : t === 'n' ? num(x[key]) : x[key] ?? '-'), csv: (x) => x[key] }))
  const sum = (k) => rows.reduce((a, x) => a + Number(x[k] || 0), 0)
  const dl = async () => { setBusy(true); try { await api.download('/admin/reports/' + kind, { ...params, format: 'csv' }, `report-${kind}-${range[0]}_${range[1]}.csv`); toast.ok('Report downloaded') } catch (e) { toast.err(e) } finally { setBusy(false) } }
  const invalid = preset === 'custom' && (!cf || !ct || cf > ct)
  const chart = useMemo(() => {
    if (!rows.length) return <Empty title="No data in this period" />
    if (kind === 'sales') return <><LineChart labels={rows.map((x) => x.day.slice(5))} series={[{ name: 'GMV', values: rows.map((x) => Number(x.gmv)), fmt: kes }, { name: 'Commission', values: rows.map((x) => Number(x.commission)), fmt: kes }]} label="GMV and commission per day" /><Legend items={[{ name: 'GMV' }, { name: 'Commission' }]} /></>
    if (kind === 'providers') return <HBars items={rows.slice(0, 10).map((x) => ({ label: x.businessName, value: Number(x.sales) }))} fmt={kes} />
    if (kind === 'riders') return <HBars items={rows.slice(0, 10).map((x) => ({ label: x.name, value: Number(x.delivered) }))} />
    if (kind === 'rider-ops') return <HBars items={rows.slice(0, 10).map((x) => ({ label: x.name, value: Number(x.totalCost) }))} fmt={kes} />
    return <Donut items={rows.map((x) => ({ label: x.name, value: Number(x.gmv) }))} fmt={kes} label="GMV by category" />
  }, [rows, kind])
  return (
    <Page title="Reports" sub={`${range[0]} to ${range[1]}`} actions={<button className="a-btn" onClick={dl} disabled={busy || invalid}>⬇ Download CSV</button>}>
      <Tabs tabs={KINDS.map(([id, label]) => ({ id, label }))} value={kind} onChange={setKind} />
      <div className="a-row a-wrap"><Seg options={PRESETS} value={preset} onChange={setPreset} />
        {preset === 'custom' && <><input type="date" value={cf} max={ct} onChange={(e) => setCf(e.target.value)} aria-label="From" style={{ width: 'auto' }} /><span>to</span><input type="date" value={ct} min={cf} max={today} onChange={(e) => setCt(e.target.value)} aria-label="To" style={{ width: 'auto' }} />{invalid && <span className="neg sm">Pick a valid range</span>}</>}</div>
      {kind === 'sales' && r.data && <div className="a-grid a-g4"><StatCard label="Orders" value={num(sum('orders'))} sub={`${sum('delivered')} delivered`} /><StatCard label="GMV" value={kes(sum('gmv'))} /><StatCard label="Commission" value={kes(sum('commission'))} /><StatCard label="Cancelled" value={num(sum('cancelled'))} /></div>}
      {kind === 'rider-ops' && r.data?.totals && <>
        <div className="a-grid a-g4"><StatCard label="Trips" value={num(r.data.totals.trips)} sub={`${num(r.data.totals.km)} km · ${num(r.data.totals.hoursOnline)} h online`} /><StatCard label="Rider earnings" value={kes(r.data.totals.earnings)} /><StatCard label="Estimated costs" value={kes(r.data.totals.totalCost)} sub={`Fuel ${kes(r.data.totals.fuelCost)} · Labour ${kes(r.data.totals.labourCost)}`} /><StatCard label="Net margin" value={kes(r.data.totals.netMargin)} sub="Delivery charged minus costs" /></div>
        <Card title="Fleet energy use"><div className="a-grid a-g3"><StatCard label="Fuel" value={`${num(r.data.fleetEnergy.litres)} L`} sub={`~${num(r.data.fleetEnergy.co2Kg)} kg CO2`} /><StatCard label="Distance" value={`${num(r.data.fleetEnergy.km)} km`} /></div>
          <LocalTable columns={[{ key: 'mode', label: 'Mode' }, { key: 'trips', label: 'Trips', align: 'r' }, { key: 'km', label: 'Km', align: 'r' }, { key: 'litres', label: 'Litres', align: 'r' }, { key: 'co2Kg', label: 'CO2 kg', align: 'r' }]} rows={r.data.fleetEnergy.byMode} pageSize={8} /></Card></>}
      <Card title={{ 'rider-ops': 'Estimated cost per rider', sales: 'Daily GMV and commission', providers: 'Top providers by sales', riders: 'Top riders by deliveries', categories: 'GMV by category' }[kind]}>{r.loading && !r.data ? <div className="a-state"><div className="a-spin" /></div> : chart}</Card>
      <LocalTable key={kind} columns={columns} rows={rows} loading={r.loading && !r.data} error={r.error} onRetry={r.reload} emptyText="No rows for this period" pageSize={15} />
    </Page>
  )
}
