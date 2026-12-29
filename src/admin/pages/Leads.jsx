import React, { useState } from 'react'
import { api } from '../../api/client'
import { useApi } from '../../api/hooks'
import { Card, ErrorBox, Field, LocalTable, Loading, Modal, Page, human, useAct, useConfirm } from '../ui'

const STATUS = ['new', 'contacted', 'interested', 'onboarded', 'declined']

export default function Leads() {
  const { data, error, loading, reload } = useApi('/admin/leads')
  const [edit, setEdit] = useState(null)
  const act = useAct(), ask = useConfirm()
  const rows = data?.items || []
  const move = async (l, status) => { if (await act(() => api.patch('/admin/leads/' + l.id, { status }), 'Updated')) reload() }
  const remove = async (l) => { if (await ask({ title: `Remove ${l.name}?`, confirmLabel: 'Remove', danger: true }) && await act(() => api.del('/admin/leads/' + l.id), 'Removed')) reload() }
  return (
    <Page title="Partner leads" sub="Businesses to bring on board. Track each one from first call to live."
      actions={<button className="a-btn" onClick={() => setEdit({ name: '', type: '', area: '', phone: '', notes: '', status: 'new' })}>＋ Add lead</button>}>
      <div className="a-row a-wrap">{STATUS.map((s) => <span key={s} className="a-card" style={{ padding: '6px 12px' }}>{human(s)} <b>{rows.filter((r) => r.status === s).length}</b></span>)}</div>
      <Card pad={false}>
        {loading && !data ? <Loading /> : error ? <ErrorBox error={error} onRetry={reload} /> : (
          <LocalTable rows={rows} csvName="partner-leads" searchKeys={['name', 'type', 'area']} emptyText="No leads yet" columns={[
            { key: 'name', label: 'Business', render: (l) => <div><b>{l.name}</b><div className="xs mut">{l.notes}</div></div> },
            { key: 'type', label: 'Type' }, { key: 'area', label: 'Area' },
            { key: 'phone', label: 'Phone', render: (l) => (l.phone ? <a href={'tel:' + l.phone}>{l.phone}</a> : <span className="mut">-</span>) },
            { key: 'status', label: 'Stage', render: (l) => <select value={l.status} aria-label={'Stage for ' + l.name} onChange={(e) => move(l, e.target.value)}>{STATUS.map((s) => <option key={s} value={s}>{human(s)}</option>)}</select> },
            { key: 'a', label: '', noCsv: true, render: (l) => <div className="a-row"><button className="a-btn sec sm" onClick={() => setEdit(l)}>Edit</button><button className="a-btn dsec sm" onClick={() => remove(l)}>✕</button></div> },
          ]} />)}
      </Card>
      {edit && <LeadForm lead={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload() }} />}
    </Page>
  )
}

function LeadForm({ lead, onClose, onSaved }) {
  const act = useAct()
  const [f, setF] = useState({ name: lead.name, type: lead.type, area: lead.area || '', phone: lead.phone || '', notes: lead.notes || '' })
  const [tried, setTried] = useState(false)
  const bad = { name: f.name.trim().length < 2 ? 'Enter the business name' : '', type: f.type.trim().length < 2 ? 'Say what kind of business' : '' }
  const save = async () => {
    setTried(true)
    if (bad.name || bad.type) return
    if (await act(() => (lead.id ? api.patch('/admin/leads/' + lead.id, f) : api.post('/admin/leads', f)), 'Saved')) onSaved()
  }
  const inp = (k, label, max, req) => <Field label={label} error={tried && req ? bad[k] : ''}><input value={f[k]} maxLength={max} aria-label={label} aria-invalid={tried && req && !!bad[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>
  return (
    <Modal title={lead.id ? 'Edit lead' : 'New lead'} onClose={onClose} footer={<><button className="a-btn sec" onClick={onClose}>Cancel</button><button className="a-btn" onClick={save}>Save</button></>}>
      {inp('name', 'Business name', 120, true)}{inp('type', 'Type (e.g. petrol station, fast food)', 60, true)}{inp('area', 'Area', 80)}{inp('phone', 'Phone', 20)}
      <Field label="Notes"><textarea value={f.notes} maxLength={600} aria-label="Notes" onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
    </Modal>
  )
}
