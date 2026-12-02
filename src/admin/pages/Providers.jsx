import React, { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../../api/client'
import { useApi } from '../../api/hooks'
import MapPanel from '../maps'
import { ApiTable, Badge, useBadges, Card, Drawer, ErrorBox, Field, Img, KV, Loading, Modal, Page, Status, Tabs, ago, dt, dtl, human, kes, num, useAct, useConfirm, useCrumb, useDrawerParam } from '../ui'

const TYPE_ICON = { shop: '🏪', laundry: '🧺', service: '🛠️', rider: '🏍️', mover: '🚚' }
const TABS = [['pending', 'Pending'], ['approved', 'Approved'], ['suspended', 'Suspended'], ['rejected', 'Rejected'], ['riders', 'Riders & movers']]
const isImg = (u) => /\.(png|jpe?g|gif|webp|avif|svg)(\?|$)/i.test(u || '') || /picsum|\/uploads\//.test(u || '')
const val = (v) => (v == null || v === '' ? null : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : Array.isArray(v) ? (v.every((x) => typeof x !== 'object') ? v.join(', ') : <Obj o={v} />) : typeof v === 'object' ? <Obj o={v} /> : /^https?:|^\/uploads/.test(String(v)) ? <a href={v} target="_blank" rel="noreferrer" style={{ color: 'var(--pri)' }}>{String(v).slice(0, 40)}…</a> : String(v))
function Obj({ o }) {
  const entries = Array.isArray(o) ? o.map((v, i) => [String(i + 1), v]) : Object.entries(o || {})
  if (!entries.length) return <span className="mut">-</span>
  return <KV items={entries.map(([k, v]) => [human(k.replace(/([A-Z])/g, ' $1')), val(v)])} />
}

export default function Providers() {
  const [sp, setSp] = useSearchParams()
  const tab = sp.get('tab') || 'pending'
  const [id, setId] = useDrawerParam('id')
  const { stats, reload: reloadBadges } = useBadges()
  const [rk, setRk] = useState(0)
  const setTab = (t) => setSp({ tab: t })
  const params = tab === 'riders' ? { type: 'rider' } : { status: tab }
  const cols = [
    { key: 'businessName', label: 'Business', sort: true, render: (p) => <div className="a-row"><span aria-hidden>{TYPE_ICON[p.type]}</span><div><b>{p.businessName}</b><div className="xs mut">{p.ownerName} · {p.ownerPhone}</div></div></div> },
    { key: 'type', label: 'Type', sort: true, render: (p) => human(p.type) },
    { key: 'status', label: 'Status', render: (p) => <><Status s={p.status} /> {p.online && <Badge tone="green">online</Badge>}</> },
    { key: 'tier', label: 'Tier', sort: true, render: (p) => human(p.tier) },
    { key: 'areaId', label: 'Area', sort: true },
    { key: 'jobsDone', label: 'Jobs', align: 'r', sort: true, render: (p) => num(p.jobsDone) },
    { key: 'ratingAvg', label: 'Rating', align: 'r', sort: true, render: (p) => (p.ratingCount ? `★ ${Number(p.ratingAvg).toFixed(1)} (${p.ratingCount})` : '-') },
    { key: 'submittedAt', label: tab === 'pending' ? 'Submitted' : 'Updated', sort: true, render: (p) => ago(p.submittedAt || p.createdAt) },
  ]
  return (
    <Page title="Providers & riders" sub="Review applications, manage partner status and tiers">
      <Tabs tabs={TABS.map(([k, l]) => ({ id: k, label: l, count: k === 'pending' ? stats?.pendingProviders : undefined }))} value={tab} onChange={setTab} />
      <ApiTable key={tab} path="/admin/providers" params={params} columns={cols} refreshKey={rk} onRow={(p) => setId(p.id)} csv="providers" searchPlaceholder="Search business, owner or phone…"
        filters={tab === 'riders' ? [{ key: 'type', label: 'Type', options: [['rider', 'Riders'], ['mover', 'Movers']] }, { key: 'status', label: 'Status', options: [['approved', 'Approved'], ['pending', 'Pending'], ['suspended', 'Suspended'], ['rejected', 'Rejected']] }] : [{ key: 'type', label: 'Type', options: [['shop', 'Shop'], ['laundry', 'Laundry'], ['service', 'Service'], ['rider', 'Rider'], ['mover', 'Mover']] }]}
        emptyText={tab === 'pending' ? 'No applications waiting' : 'No providers here'} emptyIcon={tab === 'pending' ? '🎉' : '📭'} />
      {id && <ProviderDrawer id={id} onClose={() => setId(null)} onChanged={() => { setRk((n) => n + 1); reloadBadges() }} />}
    </Page>
  )
}

function ProviderDrawer({ id, onClose, onChanged }) {
  const { data: p, error, reload } = useApi('/admin/providers/' + id)
  const act = useAct(), ask = useConfirm()
  const [tier, setTier] = useState(null)
  const [viewer, setViewer] = useState(null)
  useCrumb(p?.businessName)
  const decide = async (action) => {
    const cfg = {
      approve: { title: 'Approve this application?', message: `${p.businessName} will go live and the owner gets the ${['rider', 'mover'].includes(p.type) ? 'rider' : 'provider'} role.`, confirmLabel: 'Approve', reason: { label: 'Note to applicant (optional)' } },
      reject: { title: 'Reject this application?', message: 'The applicant is notified with your reason and can re-apply.', confirmLabel: 'Reject', danger: true, reason: { label: 'Reason', required: true, placeholder: 'e.g. ID photo unreadable' } },
      suspend: { title: 'Suspend this account?', message: 'They go offline immediately and stop receiving orders.', confirmLabel: 'Suspend', danger: true, reason: { label: 'Reason', required: true } },
    }[action]
    const r = await ask(cfg)
    if (!r) return
    if (await act(() => api.post(`/admin/providers/${id}/${action}`, r.reason ? { reason: r.reason } : {}), { approve: 'Provider approved', reject: 'Application rejected', suspend: 'Provider suspended' }[action])) { reload(); onChanged() }
  }
  const saveTier = async () => {
    const r = await ask({ title: 'Change tier?', message: `Set ${p.businessName} to ${tier}. Commission rates follow the tier.`, confirmLabel: 'Change tier' })
    if (r && await act(() => api.patch('/admin/providers/' + id, { tier }), 'Tier updated')) { reload(); onChanged() }
  }
  const files = p?.documents?.files || []
  const docNums = p ? Object.entries(p.documents || {}).filter(([k, v]) => k !== 'files' && v != null && typeof v !== 'object') : []
  const hrs = p?.hours && Object.keys(p.hours).length ? ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].filter((d) => p.hours[d]).map((d) => [human(d), p.hours[d].closed ? 'Closed' : `${p.hours[d].open} - ${p.hours[d].close}`]) : null
  return (
    <Drawer title={p ? `${TYPE_ICON[p.type]} ${p.businessName}` : 'Provider'} sub={p && `${human(p.type)} · applied ${dt(p.submittedAt || p.createdAt)}`} onClose={onClose}
      actions={p && <>
        {['pending', 'rejected', 'suspended'].includes(p.status) && <button className="a-btn" onClick={() => decide('approve')}>{p.status === 'pending' ? '✓ Approve' : 'Re-approve'}</button>}
        {p.status === 'pending' && <button className="a-btn dsec" onClick={() => decide('reject')}>Reject</button>}
        {p.status === 'approved' && <button className="a-btn dsec" onClick={() => decide('suspend')}>Suspend</button>}</>}>
      {error && !p ? <ErrorBox error={error} onRetry={reload} /> : !p ? <Loading /> : <>
        <div className="a-row a-wrap"><Status s={p.status} /><Badge>{human(p.tier)} tier</Badge>{p.verified && <Badge tone="green">verified</Badge>}{p.online && <Badge tone="green">online</Badge>}{!p.acceptingOrders && <Badge tone="amber">not accepting orders</Badge>}</div>
        {p.rejectionReason && <div className="a-note"><b>{p.status === 'suspended' ? 'Suspension' : 'Rejection'} reason:</b> {p.rejectionReason}</div>}
        {p.coverUrl && <Img src={p.coverUrl} alt="Cover" style={{ width: '100%', height: 130, objectFit: 'cover', borderRadius: 12 }} />}
        <div className="a-grid a-g2">
          <Card title="Business"><div className="a-row" style={{ marginBottom: 10 }}><div className="a-av">{p.logoUrl ? <Img src={p.logoUrl} alt="Logo" /> : TYPE_ICON[p.type]}</div><div><b>{p.businessName}</b><div className="mut sm">{p.description}</div></div></div>
            <KV items={[['Phone', p.phone], ['WhatsApp', p.whatsapp], ['Email', p.email], ['Categories', p.categories?.join(', ')], ['Area', p.areaId], ['Address', p.address], ['Landmark', p.landmark], ['Service radius', p.serviceRadiusKm && p.serviceRadiusKm + ' km']]} /></Card>
          <Card title="Owner & payout"><KV items={[['Owner', p.ownerName], ['Owner phone', p.ownerPhone], ['Owner email', p.ownerEmail], ['Payout method', p.payout?.method], ['Payout phone', p.payout?.phone], ['Account name', p.payout?.accountName], ['Approved', p.approvedAt && dtl(p.approvedAt)]]} /></Card>
        </div>
        <Card title="Documents & identity">
          {docNums.length > 0 && <KV items={docNums.map(([k, v]) => [human(k.replace(/([A-Z])/g, ' $1')), String(v)])} />}
          {files.length > 0 ? <div className="a-docs" style={{ marginTop: 12 }}>{files.map((f, i) => <button key={i} className="a-doc" onClick={() => setViewer(f)} aria-label={`View ${f.kind}`}>{isImg(f.url) ? <Img src={f.url} alt={f.kind} /> : <div style={{ height: 100, display: 'grid', placeItems: 'center', fontSize: 30 }}>📄</div>}<div><b>{human(f.kind)}</b><div className="mut">{f.status}</div></div></button>)}</div> : <div className="mut sm" style={{ marginTop: 8 }}>No document files uploaded.</div>}
        </Card>
        {Object.keys(p.vehicle || {}).length > 0 && <Card title="Vehicle"><Obj o={p.vehicle} /></Card>}
        {Object.keys(p.details || {}).length > 0 && <Card title="Application answers"><Obj o={p.details} /></Card>}
        <div className="a-grid a-g2">
          {hrs && <Card title="Opening hours"><KV items={hrs} /></Card>}
          {p.lat != null && <Card title="Pinned location" pad={false}><MapPanel markers={[{ id: 'p', lat: p.lat, lng: p.lng, emoji: TYPE_ICON[p.type], label: p.businessName }]} height={200} fitKey={p.id} /><div className="xs mut" style={{ padding: '6px 14px' }}>{p.lat.toFixed(5)}, {p.lng.toFixed(5)}</div></Card>}
        </div>
        {p.gallery?.length > 0 && <Card title="Gallery"><div className="a-docs">{p.gallery.map((g, i) => <button key={i} className="a-doc" onClick={() => setViewer({ url: g, kind: 'gallery ' + (i + 1) })}><Img src={g} alt={`Gallery ${i + 1}`} /></button>)}</div></Card>}
        <Card title="Performance & tier">
          <KV items={[['Jobs done', num(p.jobsDone)], ['Rating', p.ratingCount ? `★ ${Number(p.ratingAvg).toFixed(2)} from ${p.ratingCount}` : 'No ratings'], ['Delivered orders', p.stats?.orders], ['Total earnings', kes(p.stats?.earnings)]]} />
          {p.status === 'approved' && <div className="a-row" style={{ marginTop: 12 }}><Field label="Tier"><select value={tier ?? p.tier} onChange={(e) => setTier(e.target.value)}>{['starter', 'pro', 'business'].map((t) => <option key={t} value={t}>{human(t)}</option>)}</select></Field><button className="a-btn sec sm" style={{ alignSelf: 'flex-end' }} disabled={!tier || tier === p.tier} onClick={saveTier}>Save tier</button></div>}
        </Card>
      </>}
      {viewer && <Modal wide title={human(viewer.kind)} onClose={() => setViewer(null)} footer={<a className="a-btn sec" href={viewer.url} target="_blank" rel="noreferrer">Open original ↗</a>}>{isImg(viewer.url) ? <Img src={viewer.url} alt={viewer.kind} style={{ maxWidth: '100%', maxHeight: '65dvh', objectFit: 'contain', margin: '0 auto', borderRadius: 8 }} /> : <p>This file cannot be previewed. Use “Open original”.</p>}</Modal>}
    </Drawer>
  )
}
