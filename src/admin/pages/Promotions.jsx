import React, { useState } from 'react'
import { api } from '../../api/client'
import { useApi } from '../../api/hooks'
import { Badge, Card, Empty, ErrorBox, Field, Loading, Modal, Page, Status, Tabs, dt, kes, num, useAct } from '../ui'
import { uploadImage } from '../../marketing/media'

const PL = { home_hero: 'Home hero', home_mid: 'Home middle', explore: 'Explore', feed: 'Feed' }
const toIso = (l) => (l ? new Date(l).toISOString() : null)

function Decide({ p, mode, onClose, onDone }) {
  const act = useAct()
  const [reason, setReason] = useState(''), [startsAt, setStartsAt] = useState(''), [days, setDays] = useState(p.days), [err, setErr] = useState('')
  const go = async () => {
    if (mode === 'reject' && reason.trim().length < 3) return setErr('Give the shop a reason')
    const ok = await act(() => (mode === 'approve' ? api.post(`/admin/promos/${p.id}/approve`, { startsAt: toIso(startsAt), days: Number(days) }) : api.post(`/admin/promos/${p.id}/reject`, { reason: reason.trim() })), mode === 'approve' ? 'Approved: banner is live' : 'Rejected' + (p.paid ? ' and refunded' : ''))
    if (ok) onDone()
  }
  return <Modal title={(mode === 'approve' ? 'Approve: ' : 'Reject: ') + p.title} onClose={onClose} footer={<><button className="a-btn sec" onClick={onClose}>Cancel</button><button className={'a-btn' + (mode === 'reject' ? ' danger' : '')} onClick={go}>{mode === 'approve' ? 'Approve and schedule' : 'Reject' + (p.paid ? ' and refund' : '')}</button></>}>
    {mode === 'approve' ? <div className="a-form">
      <Field label="Starts" hint="Empty = right now"><input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} /></Field>
      <Field label="Days"><input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ''))} /></Field>
    </div> : <Field label="Reason (shown to the shop)" error={err}><textarea rows={3} value={reason} onChange={(e) => { setReason(e.target.value); setErr('') }} maxLength={300} /></Field>}
    {p.paid && mode === 'reject' && <p className="mut sm">{kes(p.total)} will be returned to the shop wallet.</p>}
  </Modal>
}

function FreeForm({ onClose, onDone }) {
  const act = useAct()
  const [f, setF] = useState({ title: '', subtitle: '', ctaLabel: '', linkUrl: '', placement: 'home_hero', days: 7, imageUrl: '', startsAt: '' }), [errs, setErrs] = useState({}), [up, setUp] = useState(false)
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))
  const save = async () => {
    const er = {}; if (!f.title.trim()) er.title = 'Title is required'; if (f.linkUrl && !/^(https?:\/\/|\/)/.test(f.linkUrl)) er.linkUrl = 'Use https:// or a path like /explore'
    setErrs(er); if (Object.keys(er).length) return
    if (await act(() => api.post('/admin/promos', { title: f.title.trim(), subtitle: f.subtitle || null, ctaLabel: f.ctaLabel || null, linkUrl: f.linkUrl || null, imageUrl: f.imageUrl || null, placement: f.placement, days: Number(f.days) || 1, startsAt: toIso(f.startsAt) }), 'Free promotion is live')) onDone()
  }
  return <Modal title="New free promotion" onClose={onClose} footer={<><button className="a-btn sec" onClick={onClose}>Cancel</button><button className="a-btn" onClick={save}>Publish</button></>}>
    <div className="a-form">
      <Field label="Title" error={errs.title} className="full"><input value={f.title} onChange={set('title')} maxLength={120} /></Field>
      <Field label="Subtitle" className="full"><input value={f.subtitle} onChange={set('subtitle')} maxLength={200} /></Field>
      <Field label="Placement"><select value={f.placement} onChange={set('placement')}>{Object.entries(PL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label="Days"><input inputMode="numeric" value={f.days} onChange={(e) => setF((x) => ({ ...x, days: e.target.value.replace(/\D/g, '') }))} /></Field>
      <Field label="Button text"><input value={f.ctaLabel} onChange={set('ctaLabel')} maxLength={24} /></Field>
      <Field label="Link" error={errs.linkUrl}><input value={f.linkUrl} onChange={set('linkUrl')} placeholder="/explore" /></Field>
      <Field label="Starts" hint="Empty = now"><input type="datetime-local" value={f.startsAt} onChange={set('startsAt')} /></Field>
      <Field label="Image"><input type="file" accept="image/*" disabled={up} onChange={async (e) => { const file = e.target.files[0]; if (!file) return; setUp(true); try { setF((x) => ({ ...x, imageUrl: '' })); setF((x) => ({ ...x })); const r = await uploadImage(file); setF((x) => ({ ...x, imageUrl: r.url })) } catch { /* shown by toast elsewhere */ } finally { setUp(false) } }} />{f.imageUrl && <img src={f.imageUrl} alt="" style={{ maxHeight: 80, marginTop: 6, borderRadius: 8 }} />}</Field>
    </div>
  </Modal>
}

export default function Promotions() {
  const [st, setSt] = useState('pending')
  const { data, error, loading, reload } = useApi('/admin/promos', { status: st })
  const [dec, setDec] = useState(null), [free, setFree] = useState(false)
  const c = data?.counts || {}
  const items = data?.items || []
  return (
    <Page title="Promotions" sub="Shop promotion requests. Approving creates a live banner; rejecting refunds the shop wallet." actions={<button className="a-btn" onClick={() => setFree(true)}>+ Free promotion</button>}>
      <Tabs value={st} onChange={setSt} tabs={[['pending', 'Waiting'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['cancelled', 'Cancelled']].map(([id, label]) => ({ id, label, count: c[id] || 0 }))} />
      {loading && !data ? <Loading /> : error && !data ? <ErrorBox error={error} onRetry={reload} /> : !items.length ? <Card><Empty icon="📢" title="Nothing here">No {st} promotions.</Empty></Card> :
        <div className="a-grid a-g3">{items.map((p) => (
          <Card key={p.id} pad={false}>
            {p.imageUrl && <img src={p.imageUrl} alt="" style={{ width: '100%', height: 130, objectFit: 'cover' }} />}
            <div className="body">
              <div className="a-row a-between"><b>{p.title}</b><Status s={p.status} /></div>
              <div className="sm mut">{p.providerName || 'Shughuli (free promo)'} · <Badge>{p.kind === 'featured' ? 'Featured product' : PL[p.placement]}</Badge></div>
              <div className="sm" style={{ margin: '6px 0' }}>{p.days} days · {kes(p.total)}{p.paid ? ' paid' : ''} · asked {dt(p.createdAt)}</div>
              {p.status === 'approved' && <div className="sm">{dt(p.startsAt)} to {dt(p.endsAt)} · <b>{num(p.impressions)}</b> views · <b>{num(p.clicks)}</b> clicks</div>}
              {p.reason && <div className="sm mut">Reason: {p.reason}</div>}
              {p.status === 'pending' && <div className="a-row" style={{ marginTop: 8 }}><button className="a-btn sm" onClick={() => setDec({ p, mode: 'approve' })}>Approve</button><button className="a-btn dsec sm" onClick={() => setDec({ p, mode: 'reject' })}>Reject</button></div>}
            </div>
          </Card>))}</div>}
      {dec && <Decide p={dec.p} mode={dec.mode} onClose={() => setDec(null)} onDone={() => { setDec(null); reload() }} />}
      {free && <FreeForm onClose={() => setFree(false)} onDone={() => { setFree(false); setSt('approved'); reload() }} />}
    </Page>
  )
}
