import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../api/client'
import { useApi, useSocketEvent } from '../../api/hooks'
import MapPanel from '../maps'
import { ApiTable, Badge, Card, Drawer, ErrorBox, Field, KV, Loading, Modal, Page, Status, LocalTable, Empty, dt, dtl, human, kes, num, ago, useAct, useConfirm, useCrumb, useDrawerParam } from '../ui'

const STATUSES = ['pending_payment', 'placed', 'accepted', 'ready', 'assigned', 'picked_up', 'on_the_way', 'delivered', 'cancelled']
const DONE = ['delivered', 'cancelled']

export default function Orders() {
  const [id, setId] = useDrawerParam('id')
  const [rk, setRk] = useState(0)
  const cats = useApi('/categories')
  const provs = useApi('/admin/providers', { status: 'approved', limit: 500 })
  const list = provs.data?.items || []
  useSocketEvent('order:update', () => setRk((n) => n + 1))
  const cols = [
    { key: 'id', label: 'Order', sort: true, render: (o) => <span className="mono b">{o.id}</span> },
    { key: 'customerName', label: 'Customer', sort: true, render: (o) => <div><b>{o.customerName}</b><div className="xs mut">{o.customerPhone}</div></div> },
    { key: 'categoryId', label: 'Category', sort: true, render: (o) => <>{human(o.categoryId)}<div className="xs mut">{o.mode}</div></> },
    { key: 'providerName', label: 'Provider', sort: true, render: (o) => o.providerName || <span className="mut">custom shop</span> },
    { key: 'riderName', label: 'Rider', sort: true, render: (o) => o.riderName || <span className="mut">-</span> },
    { key: 'total', label: 'Total', align: 'r', sort: true, render: (o) => kes(o.total) },
    { key: 'payStatus', label: 'Payment', render: (o) => <><Status s={o.payStatus} /><div className="xs mut">{o.payMethod}</div></> },
    { key: 'status', label: 'Status', sort: true, render: (o) => <Status s={o.status} /> },
    { key: 'createdAt', label: 'Placed', sort: true, render: (o) => dt(o.createdAt) },
  ]
  return (
    <Page title="Orders" sub="Every order across all categories">
      <ApiTable path="/admin/orders" columns={cols} refreshKey={rk} onRow={(o) => setId(o.id)} csv="orders" searchPlaceholder="Search order ID, customer or phone…"
        filters={[
          { key: 'status', label: 'Status', options: STATUSES.map((s) => [s, human(s)]) },
          { key: 'categoryId', label: 'Category', options: (cats.data || []).map((c) => [c.id, c.name]) },
          { key: 'payStatus', label: 'Payment', options: ['pending', 'paid', 'failed', 'refunded', 'cod'].map((s) => [s, human(s)]) },
          { key: 'providerId', label: 'Provider', options: list.filter((p) => !['rider', 'mover'].includes(p.type)).map((p) => [p.id, p.businessName]) },
          { key: 'riderId', label: 'Rider', options: list.filter((p) => ['rider', 'mover'].includes(p.type)).map((p) => [p.id, p.businessName]) },
          { key: 'from', label: 'From', type: 'date' }, { key: 'to', label: 'To', type: 'date' },
        ]} />
      {id && <OrderDrawer id={id} onClose={() => setId(null)} onChanged={() => setRk((n) => n + 1)} />}
    </Page>
  )
}

function OrderDrawer({ id, onClose, onChanged }) {
  const { data: o, error, reload } = useApi('/admin/orders/' + id)
  const act = useAct(), ask = useConfirm()
  const [modal, setModal] = useState(null)
  const [live, setLive] = useState(null)
  useCrumb(o ? 'Order ' + o.id : null)
  useSocketEvent('order:update', (e) => { if (e.id === id) reload() })
  useSocketEvent('rider:pos', (p) => { if (p.orderId === id) setLive(p) })
  useEffect(() => { setLive(null) }, [id])
  const done = o && DONE.includes(o.status)
  const toCash = async () => {
    if (await ask({ title: 'Switch to cash?', message: `The rider will collect ${kes(o.total)} on delivery and the order goes out now.`, confirmLabel: 'Switch to cash' }) && await act(() => api.post(`/admin/orders/${id}/cash`), 'Order is now cash on delivery')) { reload(); onChanged() }
  }
  const cancel = async () => {
    const refund = o.payStatus === 'paid' && o.payMethod !== 'cash'
    const r = await ask({ title: `Cancel order ${o.id}?`, message: refund ? `The customer is refunded ${kes(o.total)} to their wallet automatically.` : 'No money has been collected online, so no refund is issued.', confirmLabel: 'Cancel order', cancelLabel: 'Keep order', danger: true, reason: { label: 'Reason (sent to customer)', required: true } })
    if (r && await act(() => api.patch('/admin/orders/' + id, { status: 'cancelled', reason: r.reason }), refund ? 'Order cancelled and refunded' : 'Order cancelled')) { reload(); onChanged() }
  }
  const markers = useMemo(() => {
    if (!o) return []
    const m = [{ id: 'p', lat: o.pickup?.lat, lng: o.pickup?.lng, emoji: '📦', cls: 'order', label: 'Pickup: ' + (o.pickup?.name || '') }, { id: 'd', lat: o.dropoff?.lat, lng: o.dropoff?.lng, emoji: '🏠', cls: 'drop', label: 'Drop-off: ' + (o.dropoff?.name || '') }]
    const rl = live || (o.rider?.lastLat != null ? { lat: o.rider.lastLat, lng: o.rider.lastLng } : null)
    if (o.rider && rl && !done) m.push({ id: 'r', lat: rl.lat, lng: rl.lng, emoji: '🏍️', cls: 'rider', label: 'Rider: ' + o.rider.businessName })
    return m.filter((x) => x.lat != null)
  }, [o, live, done])
  const lines = o?.pickup?.lat && o?.dropoff?.lat ? [[o.pickup, o.dropoff]] : []
  return (
    <Drawer title={o ? 'Order ' + o.id : 'Order'} sub={o && `${human(o.categoryId)} · placed ${dtl(o.createdAt)}`} onClose={onClose}
      actions={o && !done && <>{o.status === 'pending_payment' && <button className="a-btn" onClick={toCash}>💵 Take cash instead</button>}<button className="a-btn sec" onClick={() => setModal('rider')}>Reassign rider</button><button className="a-btn dsec" onClick={cancel}>Cancel & refund</button></>}>
      {error && !o ? <ErrorBox error={error} onRetry={reload} /> : !o ? <Loading /> : <>
        <div className="a-row a-wrap"><Status s={o.status} /><Status s={o.payStatus} /><Badge>{o.payMethod}</Badge><Badge>{o.mode}</Badge>{o.rush && <Badge tone="amber">rush</Badge>}{o.leg === 'return' && <Badge tone="blue">return leg</Badge>}</div>
        {o.cancelReason && <div className="a-note"><b>Cancelled:</b> {o.cancelReason}</div>}
        <div className="a-grid a-g2">
          <Card title="People"><KV items={[['Customer', <Link to={'/admin/users?id=' + o.customerId} style={{ color: 'var(--pri)' }}>{o.customer?.name}</Link>], ['Customer phone', o.customer?.phone], ['Provider', o.provider ? <Link to={'/admin/providers?id=' + o.provider.id} style={{ color: 'var(--pri)' }}>{o.provider.businessName}</Link> : (o.shop?.name ? o.shop.name + ' (custom)' : null)], ['Rider', o.rider ? <Link to={'/admin/providers?id=' + o.rider.id} style={{ color: 'var(--pri)' }}>{o.rider.businessName}</Link> : 'Not assigned'], ['Rider phone', o.rider?.phone], ['Handover code', o.handoverCode && <span className="mono">{o.handoverCode}</span>], ['Code attempts', o.codeAttempts]]} /></Card>
          <Card title="Money"><KV items={[['Items', kes(o.itemsTotal)], ['Delivery', kes(o.quote?.delivery)], ['Service fee', kes(o.quote?.fee)], ['Night surcharge', o.quote?.night ? kes(o.quote.night) : null], ['Total', <b>{kes(o.total)}</b>], ['Platform fee', kes(o.platformFee)], ['Rider earning', kes(o.riderEarning)], ['Provider earning', kes(o.providerEarning)], ['Cash collected', o.cashCollected ? kes(o.cashCollected) : null], ['Route', o.routeKm != null ? o.routeKm + ' km' : o.quote?.km && o.quote.km + ' km (est.)']]} /></Card>
        </div>
        <div className="a-grid a-g2">
          <Card title="Timeline">{o.events.length ? <ol className="a-timeline">{o.events.map((e) => <li key={e.id}><b>{human(e.status)}</b> <span className="mut xs">{dtl(e.at)}</span>{e.note && <div className="sm">{e.note}</div>}{e.lat != null && <div className="xs mut">📍 {e.lat.toFixed(4)}, {e.lng.toFixed(4)}</div>}</li>)}</ol> : <Empty title="No events" />}</Card>
          <Card title="Route" pad={false}>{markers.length ? <MapPanel markers={markers} lines={lines} height={260} fitKey={o.id} /> : <Empty icon="🗺️" title="No coordinates" />}
            <div style={{ padding: '8px 14px' }} className="sm"><b>Pickup:</b> {o.pickup?.name} <span className="mut">{o.pickup?.landmark}</span><br /><b>Drop-off:</b> {o.dropoff?.name} <span className="mut">{o.dropoff?.landmark}</span></div></Card>
        </div>
        <Card title="Items" pad={false}>
          <LocalTable columns={[{ key: 'name', label: 'Item' }, { key: 'qty', label: 'Qty', align: 'r' }, { key: 'price', label: 'Price', align: 'r', render: (l) => kes(l.price) }, { key: 'sub', label: 'Subtotal', align: 'r', render: (l) => kes((l.qty || 1) * (l.price || 0)), csv: (l) => (l.qty || 1) * (l.price || 0) }]} rows={[...(o.lines || []), ...(o.extras || [])]} pageSize={20} emptyText="No line items" />
        </Card>
        {o.payments.length > 0 && <Card title="Payments" pad={false}><LocalTable columns={[{ key: 'createdAt', label: 'When', render: (p) => dt(p.createdAt) }, { key: 'method', label: 'Method' }, { key: 'amount', label: 'Amount', align: 'r', render: (p) => kes(p.amount) }, { key: 'status', label: 'Status', render: (p) => <Status s={p.status} /> }, { key: 'mpesaReceipt', label: 'M-Pesa receipt', render: (p) => p.mpesaReceipt || '-' }]} rows={o.payments} /></Card>}
        <Card title="Notes" actions={<button className="a-btn sec sm" onClick={() => setModal('notes')}>Edit</button>}>{o.notes || <span className="mut">No notes. {o.rideNotes}</span>}</Card>
      </>}
      {modal === 'rider' && <ReassignModal o={o} onClose={() => setModal(null)} onSaved={() => { setModal(null); reload(); onChanged() }} />}
      {modal === 'notes' && <NotesModal o={o} onClose={() => setModal(null)} onSaved={() => { setModal(null); reload(); onChanged() }} />}
    </Drawer>
  )
}

function ReassignModal({ o, onClose, onSaved }) {
  const riders = useApi('/admin/providers', { status: 'approved', type: 'rider', limit: 200 })
  const movers = useApi('/admin/providers', { status: 'approved', type: 'mover', limit: 200 })
  const act = useAct()
  const [sel, setSel] = useState(o.riderId || '')
  const all = [...(riders.data?.items || []), ...(movers.data?.items || [])]
  const save = async () => { if (await act(() => api.patch('/admin/orders/' + o.id, { riderId: sel || null }), sel ? 'Rider reassigned' : 'Rider unassigned')) onSaved() }
  return <Modal title="Reassign rider" onClose={onClose} footer={<><button className="a-btn sec" onClick={onClose}>Cancel</button><button className="a-btn" disabled={(sel || null) === (o.riderId || null)} onClick={save}>Save</button></>}>
    {(riders.loading || movers.loading) && !all.length ? <Loading /> : <Field label="Rider" hint="Both riders are notified of the change.">
      <select value={sel} onChange={(e) => setSel(e.target.value)}><option value="">Unassigned</option>{all.map((r) => <option key={r.id} value={r.id}>{r.businessName} ({r.type}{r.online ? ', online' : ', offline'})</option>)}</select></Field>}</Modal>
}
function NotesModal({ o, onClose, onSaved }) {
  const act = useAct(); const [v, setV] = useState(o.notes || '')
  return <Modal title="Order notes" onClose={onClose} footer={<><button className="a-btn sec" onClick={onClose}>Cancel</button><button className="a-btn" onClick={async () => { if (await act(() => api.patch('/admin/orders/' + o.id, { notes: v }), 'Notes saved')) onSaved() }}>Save</button></>}><Field label="Notes (max 500)"><textarea maxLength={500} value={v} onChange={(e) => setV(e.target.value)} /></Field></Modal>
}
