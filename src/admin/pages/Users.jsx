import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../api/client'
import { useApi } from '../../api/hooks'
import MapPanel from '../maps'
import { ApiTable, Badge, Card, Drawer, Empty, ErrorBox, Field, KV, Loading, LocalTable, Modal, Page, Status, Tabs, dt, dtl, human, initials, kes, num, ago, useAct, useConfirm, useCrumb, useDrawerParam } from '../ui'

const ROLES = ['customer', 'provider', 'rider', 'admin']

export default function Users() {
  const [id, setId] = useDrawerParam('id')
  const [rk, setRk] = useState(0)
  const cols = [
    { key: 'name', label: 'User', sort: true, render: (u) => <div className="a-row"><span className="a-av" style={{ width: 34, height: 34, fontSize: 13 }}>{initials(u.name)}</span><div><b>{u.name}</b><div className="xs mut">{u.email || 'no email'}</div></div></div> },
    { key: 'phone', label: 'Phone', sort: true, render: (u) => <span className="mono">{u.phone}</span> },
    { key: 'roles', label: 'Roles', render: (u) => <div className="a-row a-wrap" style={{ gap: 4 }}>{u.roles.filter((r) => r !== 'customer' || u.roles.length === 1).map((r) => <Badge key={r} tone={r === 'admin' ? 'blue' : ''}>{r}</Badge>)}</div> },
    { key: 'status', label: 'Status', render: (u) => <Status s={u.status} /> },
    { key: 'walletBalance', label: 'Wallet', align: 'r', sort: true, render: (u) => kes(u.walletBalance) },
    { key: 'locationConsent', label: 'Location', render: (u) => (u.locationConsent ? <Badge tone="green">consented</Badge> : <span className="mut xs">off</span>) },
    { key: 'createdAt', label: 'Joined', sort: true, render: (u) => dt(u.createdAt) },
  ]
  return (
    <Page title="Users" sub="Customers, partners and staff accounts">
      <ApiTable path="/admin/users" columns={cols} refreshKey={rk} onRow={(u) => setId(u.id)} csv="users" searchPlaceholder="Search name, phone or email…"
        filters={[{ key: 'role', label: 'Role', options: ROLES.map((r) => [r, human(r)]) }, { key: 'status', label: 'Status', options: [['active', 'Active'], ['suspended', 'Blocked'], ['deleted', 'Deleted']] }]} />
      {id && <UserDrawer id={id} onClose={() => setId(null)} onChanged={() => setRk((n) => n + 1)} />}
    </Page>
  )
}

function UserDrawer({ id, onClose, onChanged }) {
  const { data: u, error, reload } = useApi('/admin/users/' + id)
  const [tab, setTab] = useState('profile')
  const [modal, setModal] = useState(null)
  const act = useAct(), ask = useConfirm()
  useCrumb(u?.name)
  const patch = async (body, ok) => { const r = await act(() => api.patch('/admin/users/' + id, body), ok); if (r) { reload(); onChanged() } return !!r }
  const toggleBlock = async () => {
    const block = u.status === 'active'
    const r = await ask({ title: block ? 'Block this user?' : 'Unblock this user?', message: block ? 'They will be signed out of ordering and notified.' : 'They regain access to their account.', confirmLabel: block ? 'Block user' : 'Unblock', danger: block, reason: { label: 'Reason', required: block } })
    if (r) patch({ status: block ? 'suspended' : 'active', reason: r.reason || undefined }, block ? 'User blocked' : 'User unblocked')
  }
  return (
    <Drawer title={u ? u.name : 'User'} sub={u && `${u.phone} · joined ${dt(u.createdAt)}`} onClose={onClose}
      actions={u && u.status !== 'deleted' && <button className={'a-btn ' + (u.status === 'active' ? 'dsec' : '')} onClick={toggleBlock}>{u.status === 'active' ? 'Block' : 'Unblock'}</button>}>
      {error && !u ? <ErrorBox error={error} onRetry={reload} /> : !u ? <Loading /> : <>
        <div className="a-row a-wrap"><Status s={u.status} />{u.roles.map((r) => <Badge key={r} tone={r === 'admin' ? 'blue' : ''}>{r}</Badge>)}{u.locationConsent && <Badge tone="green">location consent</Badge>}{u.phoneVerified && <Badge tone="green">phone verified</Badge>}</div>
        <Tabs value={tab} onChange={setTab} tabs={[{ id: 'profile', label: 'Profile' }, { id: 'orders', label: 'Orders', count: u.orders.length }, { id: 'wallet', label: 'Wallet' }, { id: 'privacy', label: 'Consents & location' }, { id: 'audit', label: 'Audit trail' }]} />
        {tab === 'profile' && <>
          <Card title="Account" actions={u.status !== 'deleted' && <><button className="a-btn sec sm" onClick={() => setModal('profile')}>Edit</button><button className="a-btn sec sm" onClick={() => setModal('roles')}>Change roles</button></>}>
            <KV items={[['Name', u.name], ['Phone', u.phone], ['Email', u.email], ['Roles', u.roles.join(', ')], ['Area', u.areaId], ['Language', u.lang], ['Marketing opt-in', u.marketingOptIn ? 'Yes' : 'No'], ['Terms version', u.termsVersion], ['Last login', dtl(u.lastLoginAt)], ['Deletion requested', u.deletionRequestedAt && dtl(u.deletionRequestedAt)]]} />
          </Card>
          {u.provider && <Card title="Partner account"><KV items={[['Business', u.provider.businessName], ['Type', human(u.provider.type)], ['Status', <Status s={u.provider.status} />], ['Tier', u.provider.tier], ['Jobs done', u.provider.jobsDone], ['Rating', u.provider.ratingAvg && Number(u.provider.ratingAvg).toFixed(1)]]} /><Link className="a-btn sec sm" style={{ marginTop: 8 }} to={'/admin/providers?id=' + u.provider.id}>Open provider</Link></Card>}
          {u.addresses.length > 0 && <Card title="Saved addresses"><KV items={u.addresses.map((a) => [a.label, [a.landmark, a.areaId].filter(Boolean).join(' · ')])} /></Card>}
        </>}
        {tab === 'orders' && (u.orders.length ? <LocalTable columns={[{ key: 'id', label: 'Order', render: (o) => <Link className="mono b" to={'/admin/orders?id=' + o.id}>{o.id}</Link> }, { key: 'categoryId', label: 'Category' }, { key: 'total', label: 'Total', align: 'r', render: (o) => kes(o.total) }, { key: 'status', label: 'Status', render: (o) => <Status s={o.status} /> }, { key: 'createdAt', label: 'Date', render: (o) => dt(o.createdAt) }]} rows={u.orders} pageSize={10} /> : <Empty title="No orders yet" />)}
        {tab === 'wallet' && <>
          <Card title="Wallet" actions={u.status !== 'deleted' && <button className="a-btn sm" onClick={() => setModal('wallet')}>± Adjust balance</button>}><div style={{ fontSize: 28, fontWeight: 800 }}>{kes(u.walletBalance)}</div><div className="mut sm">Current balance</div></Card>
          <Card title="Recent ledger" pad={false}>{u.ledger.length ? <LocalTable columns={[{ key: 'createdAt', label: 'When', render: (l) => dt(l.createdAt) }, { key: 'kind', label: 'Type', render: (l) => human(l.kind) }, { key: 'amount', label: 'Amount', align: 'r', render: (l) => <b className={l.amount < 0 ? 'neg' : 'pos'}>{l.amount > 0 ? '+' : ''}{num(l.amount)}</b> }, { key: 'balanceAfter', label: 'Balance', align: 'r', render: (l) => num(l.balanceAfter) }, { key: 'note', label: 'Note' }]} rows={u.ledger} pageSize={10} /> : <Empty title="No ledger entries" />}</Card>
        </>}
        {tab === 'privacy' && <>
          <Card title="Consents">{u.consents.length ? <KV items={u.consents.map((c) => [c.docSlug + ' v' + c.version, 'Accepted ' + dtl(c.acceptedAt)])} /> : <span className="mut">No recorded consents.</span>}</Card>
          <Card title="Location">
            {u.locationConsent ? (u.lastLat != null ? <><KV items={[['Consent', 'Granted'], ['Last known', `${u.lastLat.toFixed(5)}, ${u.lastLng.toFixed(5)}`], ['Recorded', dtl(u.lastLocationAt) + ' (' + ago(u.lastLocationAt) + ')']]} /><div style={{ marginTop: 10 }}><MapPanel markers={[{ id: 'u', lat: u.lastLat, lng: u.lastLng, emoji: '👤', label: u.name }]} height={220} fitKey={u.id} /></div><div className="a-note" style={{ marginTop: 10 }}>Full location history is not exposed by the API; only the last consented position is available.</div></> : <span className="mut">Consent granted, but no location has been recorded yet.</span>)
              : <div className="a-info">🔒 This user has not consented to location sharing. No location data is stored or shown.</div>}
          </Card>
        </>}
        {tab === 'audit' && <UserAudit id={id} />}
      </>}
      {modal === 'profile' && <ProfileModal u={u} onClose={() => setModal(null)} onSave={async (b) => { if (await patch(b, 'Profile updated')) setModal(null) }} />}
      {modal === 'roles' && <RolesModal u={u} onClose={() => setModal(null)} onSave={async (b) => { if (await patch(b, 'Roles updated')) setModal(null) }} />}
      {modal === 'wallet' && <WalletModal u={u} onClose={() => setModal(null)} onSave={async (b) => { if (await patch(b, 'Wallet adjusted')) setModal(null) }} />}
    </Drawer>
  )
}

function UserAudit({ id }) {
  const [mode, setMode] = useState('about')
  const r = useApi('/admin/audit', mode === 'about' ? { entity: 'user', entityId: id, limit: 50 } : { actorId: id, limit: 50 }, { deps: [mode] })
  const cols = [{ key: 'at', label: 'When', render: (a) => dt(a.at) }, { key: 'action', label: 'Action', render: (a) => <span className="mono">{a.action}</span> }, { key: 'actorName', label: 'By' }, { key: 'meta', label: 'Details', render: (a) => <span className="xs mut">{JSON.stringify(a.meta).slice(0, 90)}</span>, noCsv: true }]
  return <><div className="a-row"><button className={'a-btn sm ' + (mode === 'about' ? '' : 'sec')} onClick={() => setMode('about')}>Actions on this user</button><button className={'a-btn sm ' + (mode === 'by' ? '' : 'sec')} onClick={() => setMode('by')}>Actions by this user</button></div>
    <LocalTable columns={cols} rows={r.data?.items || []} loading={r.loading && !r.data} error={r.error} onRetry={r.reload} emptyText="No audit entries" pageSize={10} /></>
}
function ProfileModal({ u, onClose, onSave }) {
  const [name, setName] = useState(u.name), [email, setEmail] = useState(u.email || '')
  return <Modal title="Edit profile" onClose={onClose} footer={<><button className="a-btn sec" onClick={onClose}>Cancel</button><button className="a-btn" onClick={() => onSave({ name, email: email.trim() || null })}>Save</button></>}>
    <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} /></Field><Field label="Email" hint="Leave empty to remove"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field></Modal>
}
function RolesModal({ u, onClose, onSave }) {
  const [roles, setRoles] = useState(u.roles)
  const tog = (r) => setRoles((s) => (s.includes(r) ? s.filter((x) => x !== r) : [...s, r]))
  return <Modal title="Change roles" onClose={onClose} footer={<><button className="a-btn sec" onClick={onClose}>Cancel</button><button className="a-btn" onClick={() => onSave({ roles: roles.includes('customer') ? roles : [...roles, 'customer'] })}>Save roles</button></>}>
    <p className="mut sm">Every account keeps the customer role. Granting provider/rider here does not create a partner profile; use the application flow for that.</p>
    {ROLES.map((r) => <label key={r} className="a-chk"><input type="checkbox" checked={roles.includes(r) || r === 'customer'} disabled={r === 'customer'} onChange={() => tog(r)} />{human(r)}{r === 'admin' && <Badge tone="red">full console access</Badge>}</label>)}</Modal>
}
function WalletModal({ u, onClose, onSave }) {
  const [amount, setAmount] = useState(''), [note, setNote] = useState('')
  const n = Number(amount)
  const bad = !Number.isInteger(n) || n === 0 || note.trim().length < 3
  return <Modal title="Adjust wallet" onClose={onClose} footer={<><button className="a-btn sec" onClick={onClose}>Cancel</button><button className="a-btn" disabled={bad} onClick={() => onSave({ walletAdjust: { amount: n, note: note.trim() } })}>Apply adjustment</button></>}>
    <p>Current balance: <b>{kes(u.walletBalance)}</b>{!bad && <> → <b>{kes(u.walletBalance + n)}</b></>}</p>
    <Field label="Amount (KES)" hint="Positive credits the wallet, negative debits it. Whole shillings."><input type="number" step="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 200 or -150" autoFocus /></Field>
    <Field label="Reason" hint="Required, recorded in the ledger and audit log"><textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Goodwill credit for delayed order" /></Field></Modal>
}
