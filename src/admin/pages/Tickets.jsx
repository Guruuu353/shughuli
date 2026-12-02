import React, { useEffect, useRef, useState } from 'react'
import { api } from '../../api/client'
import { useApi } from '../../api/hooks'
import { ApiTable, Badge, Drawer, ErrorBox, Field, KV, Loading, Page, Status, ago, dtl, human, useAct, useBadges, useConfirm, useDrawerParam, useToast } from '../ui'

const STATUSES = ['open', 'pending', 'resolved', 'closed']

export default function Tickets() {
  const [id, setId] = useDrawerParam('id')
  const [rk, setRk] = useState(0)
  const { reload: reloadBadges } = useBadges()
  const changed = () => { setRk((n) => n + 1); reloadBadges() }
  const cols = [
    { key: 'subject', label: 'Ticket', render: (t) => <div><b>{t.subject}</b><div className="xs mut">{t.orderId ? `Order ${t.orderId} · ` : ''}{t.messages} message{t.messages === 1 ? '' : 's'}</div></div> },
    { key: 'userName', label: 'Customer', sort: true, render: (t) => <div>{t.userName}<div className="xs mut">{t.userPhone}</div></div> },
    { key: 'status', label: 'Status', render: (t) => <Status s={t.status} /> },
    { key: 'priority', label: 'Priority', render: (t) => <Status s={t.priority} /> },
    { key: 'updatedAt', label: 'Updated', sort: true, render: (t) => ago(t.updatedAt) },
  ]
  return (
    <Page title="Tickets" sub="Support inbox: reply, resolve and close customer tickets">
      <ApiTable path="/admin/tickets" columns={cols} refreshKey={rk} onRow={(t) => setId(t.id)} searchPlaceholder="Search subject, name or phone…" emptyText="No tickets" emptyIcon="🎧"
        filters={[{ key: 'status', label: 'Status', options: STATUSES.map((s) => [s, human(s)]) }, { key: 'priority', label: 'Priority', options: ['high', 'normal', 'low'].map((s) => [s, human(s)]) }]} />
      {id && <TicketDrawer id={id} onClose={() => setId(null)} onChanged={changed} />}
    </Page>
  )
}

function TicketDrawer({ id, onClose, onChanged }) {
  const { data: t, error, loading, reload } = useApi('/admin/tickets/' + id)
  const act = useAct(), ask = useConfirm(), toast = useToast()
  const [body, setBody] = useState(''), [after, setAfter] = useState('pending'), [file, setFile] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const end = useRef(null)
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'end' }) }, [t?.messages?.length])
  const done = () => { reload(); onChanged() }
  const send = async () => {
    if (!body.trim()) { setErr('Write a reply first'); return }
    setErr(''); setBusy(true)
    try {
      let attachmentUrl
      if (file) attachmentUrl = (await api.upload(file, 'image')).url
      await api.post(`/admin/tickets/${id}/reply`, { body: body.trim(), status: after, attachmentUrl })
      toast.ok('Reply sent'); setBody(''); setFile(null); done()
    } catch (e) { setErr(e.message); toast.err(e) } finally { setBusy(false) }
  }
  const patch = async (p, msg) => { if (await act(() => api.patch('/admin/tickets/' + id, p), msg)) done() }
  const close = async () => { const r = await ask({ title: 'Close this ticket?', message: 'The customer is notified and can no longer receive replies on it. You can reopen it later.', confirmLabel: 'Close ticket', danger: true }); if (r && await act(() => api.post(`/admin/tickets/${id}/close`), 'Ticket closed')) done() }
  const closed = t?.status === 'closed'
  return (
    <Drawer title={t?.subject || 'Ticket'} sub={t && `${t.userName} · ${t.userPhone}`} onClose={onClose}
      actions={t && (closed ? <button className="a-btn sec sm" onClick={() => patch({ status: 'open' }, 'Ticket reopened')}>Reopen</button> : <button className="a-btn dsec sm" onClick={close}>Close ticket</button>)}>
      {loading && !t ? <Loading /> : error && !t ? <ErrorBox error={error} onRetry={reload} /> : t && <div className="a-stack">
        <div className="a-row a-wrap">
          <Status s={t.status} />
          <label className="a-row sm mut" style={{ gap: 6 }}>Priority
            <select style={{ width: 'auto' }} value={t.priority} onChange={(e) => patch({ priority: e.target.value }, 'Priority updated')} aria-label="Priority">{['low', 'normal', 'high'].map((p) => <option key={p} value={p}>{human(p)}</option>)}</select></label>
          {!closed && <label className="a-row sm mut" style={{ gap: 6 }}>Status
            <select style={{ width: 'auto' }} value={t.status} onChange={(e) => patch({ status: e.target.value }, 'Status updated')} aria-label="Status">{['open', 'pending', 'resolved'].map((p) => <option key={p} value={p}>{human(p)}</option>)}</select></label>}
        </div>
        <KV items={[['Opened', dtl(t.createdAt)], t.orderId && ['Order', <span className="mono">{t.orderId}</span>]]} />
        <div className="a-stack" style={{ gap: 10 }} aria-label="Conversation">
          {t.messages.map((m) => (
            <div key={m.id} style={{ alignSelf: m.isStaff ? 'flex-end' : 'flex-start', maxWidth: '88%', background: m.isStaff ? 'var(--pri)' : 'var(--bg2, var(--line))', color: m.isStaff ? '#fff' : 'inherit', borderRadius: 12, padding: '8px 12px' }}>
              <div className="xs" style={{ opacity: .8 }}>{m.authorName}{m.isStaff && ' (staff)'} · {ago(m.createdAt)}</div>
              <div style={{ whiteSpace: 'pre-wrap' }}>{m.body}</div>
              {m.attachmentUrl && <a href={m.attachmentUrl} target="_blank" rel="noreferrer" className="sm" style={{ color: 'inherit', textDecoration: 'underline' }}>Attachment</a>}
            </div>))}
          <div ref={end} />
        </div>
        {closed ? <div className="a-note">This ticket is closed. Reopen it to continue the conversation.</div> : (
          <div className="a-stack" style={{ gap: 8 }}>
            <Field label="Reply" error={err}><textarea rows={4} value={body} maxLength={4000} onChange={(e) => setBody(e.target.value)} placeholder="Write a reply to the customer…" /></Field>
            <div className="a-row a-wrap a-between">
              <div className="a-row a-wrap">
                <label className="a-row sm mut" style={{ gap: 6 }}>After sending, mark as
                  <select style={{ width: 'auto' }} value={after} onChange={(e) => setAfter(e.target.value)}><option value="pending">Pending (awaiting customer)</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select></label>
                <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files[0] || null)} aria-label="Attach image" />
              </div>
              <button className="a-btn" disabled={busy} onClick={send}>{busy ? 'Sending…' : 'Send reply'}</button>
            </div>
          </div>)}
      </div>}
    </Drawer>
  )
}
