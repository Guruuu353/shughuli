import React, { useEffect, useState } from 'react'
import { api } from '../../api/client'
import { useApi } from '../../api/hooks'
import { Badge, Card, Empty, ErrorBox, Field, Loading, Page, dt, num, useAct, useConfirm } from '../ui'

const CH = { inapp: 'In-app notification', push: 'Push notification', sms: 'SMS' }

export default function Broadcasts() {
  const areas = useApi('/areas'), hist = useApi('/admin/broadcasts')
  const act = useAct(), ask = useConfirm()
  const [f, setF] = useState({ title: '', body: '', channel: 'inapp', areaId: '', role: '', activeDays: '' })
  const [aud, setAud] = useState(null), [errs, setErrs] = useState({}), [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))
  useEffect(() => {
    let off = false
    const t = setTimeout(() => api.get('/admin/broadcasts/audience', { channel: f.channel, areaId: f.areaId, role: f.role, activeDays: f.activeDays }).then((r) => !off && setAud(r)).catch(() => !off && setAud(null)), 200)
    return () => { off = true; clearTimeout(t) }
  }, [f.channel, f.areaId, f.role, f.activeDays])
  const smsLen = (f.title + ': ' + f.body).length + ' Reply STOP to opt out.'.length
  const send = async () => {
    const er = {}; if (f.title.trim().length < 2) er.title = 'Add a title'; if (f.body.trim().length < 2) er.body = 'Write a message'
    setErrs(er); if (Object.keys(er).length) return
    if (!(await ask({ title: `Send to ${num(aud?.optedIn || 0)} people?`, message: `${aud?.excluded || 0} people in this segment have not opted in and will be skipped. This cannot be undone.`, confirmLabel: 'Send now' }))) return
    setBusy(true)
    const ok = await act(() => api.post('/admin/broadcasts', { title: f.title.trim(), body: f.body.trim(), channel: f.channel, segment: { areaId: f.areaId || null, role: f.role || null, activeDays: f.activeDays ? Number(f.activeDays) : null } }), 'Broadcast sent')
    setBusy(false); if (ok) { setF((x) => ({ ...x, title: '', body: '' })); hist.reload() }
  }
  return (
    <Page title="Broadcasts" sub="Marketing messages go only to people who opted in. Order updates are never affected.">
      <div className="a-grid a-g2">
        <Card title="Compose">
          <div className="a-form">
            <Field label="Channel"><select value={f.channel} onChange={set('channel')} aria-label="Channel">{Object.entries(CH).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label="Area"><select value={f.areaId} onChange={set('areaId')} aria-label="Area"><option value="">All areas</option>{(areas.data || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
            <Field label="Who"><select value={f.role} onChange={set('role')} aria-label="Role"><option value="">Everyone</option><option value="customer">Customers</option><option value="provider">Shops / providers</option><option value="rider">Riders</option></select></Field>
            <Field label="Active in last (days)" hint="Empty = any time"><input inputMode="numeric" value={f.activeDays} onChange={(e) => setF((x) => ({ ...x, activeDays: e.target.value.replace(/\D/g, '') }))} /></Field>
            <Field label="Title" error={errs.title} className="full"><input value={f.title} maxLength={80} onChange={set('title')} /></Field>
            <Field label="Message" error={errs.body} className="full" hint={f.channel === 'sms' ? `${smsLen} characters incl. footer “Reply STOP to opt out.”` : undefined}><textarea rows={4} maxLength={600} value={f.body} onChange={set('body')} /></Field>
          </div>
          <div className="a-note" style={{ margin: '12px 0' }} data-testid="audience">
            {aud ? <><b>{num(aud.optedIn)}</b> opted in will receive this · <b>{num(aud.excluded)}</b> excluded (not opted in for this channel) · {num(aud.total)} in segment</> : 'Counting…'}
          </div>
          <button className="a-btn" disabled={busy || !aud?.optedIn} onClick={send}>{busy ? 'Sending…' : 'Send broadcast'}</button>
        </Card>
        <Card title="History">
          {hist.loading && !hist.data ? <Loading /> : hist.error ? <ErrorBox error={hist.error} onRetry={hist.reload} /> : !hist.data?.items.length ? <Empty icon="📨" title="No broadcasts yet" /> :
            hist.data.items.map((b) => <div key={b.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
              <div className="a-row a-between"><b>{b.title}</b><Badge>{CH[b.channel]}</Badge></div>
              <div className="sm mut">{dt(b.createdAt)} · {b.sender || 'admin'}</div>
              <div className="sm">{b.body}</div>
              <div className="xs mut">Segment {num(b.audience)} · opted in {num(b.optedIn)} · excluded {num(b.excluded)} · sent {num(b.sent)}{b.failed ? ` · failed ${b.failed}` : ''}</div>
            </div>)}
        </Card>
      </div>
    </Page>
  )
}
