import React, { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../../api/client'
import { useApi } from '../../api/hooks'
import { ApiTable, Badge, Card, Empty, ErrorBox, HBars, KV, Loading, LocalTable, Modal, Page, StatCard, Status, Tabs, dt, dtl, human, kes, num, useAct, useBadges, useConfirm } from '../ui'

const TABS = [['payments', 'Payments'], ['ledger', 'Ledger'], ['payouts', 'Payout queue'], ['wallets', 'Wallets & cash']]

function MoneySummary() {
  const { data, error } = useApi('/admin/payments/summary')
  if (error) return null
  const d = data
  return <div className="a-grid a-g4" data-testid="money-summary">
    <StatCard icon="🔒" label="Held in escrow" value={d ? kes(d.heldInEscrow.amount) : '…'} sub={d && `${d.heldInEscrow.orders} paid order(s) in progress`} />
    <StatCard icon="🏪" label="Owed to shops" value={d ? kes(d.owedToShops.amount) : '…'} sub={d && `${d.owedToShops.people} shop wallet(s)`} />
    <StatCard icon="🏍️" label="Owed to riders" value={d ? kes(d.owedToRiders.amount) : '…'} sub={d && `${d.payoutsPending.n} payout(s) waiting: ${kes(d.payoutsPending.amount)}`} />
    <StatCard icon="🏦" label="Platform revenue" value={d ? kes(d.platformRevenue.period) : '…'} sub={d && `Last 30 days · all time ${kes(d.platformRevenue.allTime)}`} />
  </div>
}

export default function Payments() {
  const [sp, setSp] = useSearchParams()
  const tab = sp.get('tab') || 'payments'
  const { stats } = useBadges()
  return (
    <Page title="Payments" sub="M-Pesa receipts, wallet ledger, payouts and balances">
      <MoneySummary />
      <Tabs tabs={TABS.map(([id, label]) => ({ id, label, count: id === 'payouts' ? stats?.pendingPayouts || undefined : undefined }))} value={tab} onChange={(t) => setSp({ tab: t })} />
      {tab === 'payments' && <PaymentsTab />}
      {tab === 'ledger' && <LedgerTab />}
      {tab === 'payouts' && <PayoutsTab />}
      {tab === 'wallets' && <WalletsTab />}
    </Page>
  )
}

function PaymentsTab() {
  const [sel, setSel] = useState(null)
  const cols = [
    { key: 'createdAt', label: 'When', sort: true, render: (p) => dt(p.createdAt) },
    { key: 'userName', label: 'User', sort: true },
    { key: 'purpose', label: 'Purpose', render: (p) => <>{human(p.purpose)}{p.orderId && <div className="xs mono mut">{p.orderId}</div>}</> },
    { key: 'method', label: 'Method', render: (p) => <Badge>{p.method}</Badge> },
    { key: 'amount', label: 'Amount', align: 'r', sort: true, render: (p) => kes(p.amount) },
    { key: 'mpesaReceipt', label: 'M-Pesa receipt', render: (p) => (p.mpesaReceipt ? <span className="mono b">{p.mpesaReceipt}</span> : <span className="mut">-</span>) },
    { key: 'status', label: 'Status', render: (p) => <Status s={p.status} /> },
  ]
  return <>
    <ApiTable path="/admin/payments" columns={cols} csv="payments" onRow={setSel} searchPlaceholder="Search receipt, order ID or phone…"
      filters={[{ key: 'status', label: 'Status', options: ['initiated', 'pending', 'success', 'failed', 'cancelled', 'refunded'].map((s) => [s, human(s)]) }, { key: 'purpose', label: 'Purpose', options: ['order', 'wallet_topup', 'promotion', 'budget_topup'].map((s) => [s, human(s)]) }, { key: 'method', label: 'Method', options: ['mpesa', 'wallet', 'cash'].map((s) => [s, human(s)]) }, { key: 'from', label: 'From', type: 'date' }, { key: 'to', label: 'To', type: 'date' }]} />
    {sel && <Modal title="Payment detail" onClose={() => setSel(null)} footer={sel.orderId && <Link className="a-btn sec" to={'/admin/orders?id=' + sel.orderId}>Open order</Link>}>
      <KV items={[['ID', <span className="mono xs">{sel.id}</span>], ['Status', <Status s={sel.status} />], ['Amount', kes(sel.amount)], ['Method', sel.method], ['Purpose', human(sel.purpose)], ['User', <Link to={'/admin/users?id=' + sel.userId} style={{ color: 'var(--pri)' }}>{sel.userName}</Link>], ['Phone', sel.phone], ['M-Pesa receipt', sel.mpesaReceipt], ['Result', sel.resultDesc], ['Created', dtl(sel.createdAt)]]} /></Modal>}
  </>
}

function LedgerTab() {
  const cols = [
    { key: 'id', label: '#', sort: true },
    { key: 'createdAt', label: 'When', sort: true, render: (l) => dt(l.createdAt) },
    { key: 'userName', label: 'User', sort: true, render: (l) => <Link to={'/admin/users?id=' + l.userId} style={{ color: 'var(--pri)' }}>{l.userName}</Link> },
    { key: 'kind', label: 'Type', render: (l) => <Badge>{human(l.kind)}</Badge> },
    { key: 'amount', label: 'Amount', align: 'r', sort: true, render: (l) => <b className={l.amount < 0 ? 'neg' : 'pos'}>{l.amount > 0 ? '+' : ''}{num(l.amount)}</b> },
    { key: 'balanceAfter', label: 'Balance after', align: 'r', render: (l) => num(l.balanceAfter) },
    { key: 'orderId', label: 'Order', render: (l) => (l.orderId ? <Link className="mono" to={'/admin/orders?id=' + l.orderId}>{l.orderId}</Link> : '-') },
    { key: 'note', label: 'Note' },
  ]
  return <ApiTable path="/admin/ledger" columns={cols} csv="ledger" noSearch pageSize={30}
    filters={[{ key: 'kind', label: 'Type', options: ['topup', 'order_payment', 'refund', 'earning', 'reimbursement', 'commission', 'payout', 'adjustment', 'bonus'].map((s) => [s, human(s)]) }, { key: 'from', label: 'From', type: 'date' }, { key: 'to', label: 'To', type: 'date' }]} />
}

function PayoutsTab() {
  const act = useAct(), ask = useConfirm()
  const { reload: reloadBadges } = useBadges()
  const [rk, setRk] = useState(0)
  const ms = useApi('/admin/payments/mpesa-settings')
  const b2c = !!ms.data?.checks?.find((c) => c.key === 'b2c')?.ok
  const payB2c = async (p) => {
    const r = await ask({ title: `Send ${kes(p.amount)} via M-Pesa?`, message: `Money goes straight to ${p.method?.phone || p.userPhone} using B2C. This cannot be undone.`, confirmLabel: 'Send now' })
    if (r && await act(() => api.post(`/admin/payouts/${p.id}/pay`, { b2c: true }), 'Payout sent')) { setRk((n) => n + 1); reloadBadges() }
  }
  const pay = async (p) => {
    const r = await ask({ title: `Mark ${kes(p.amount)} as paid?`, message: `Send ${kes(p.amount)} to ${p.userName} on M-Pesa (${p.method?.phone || p.userPhone}) first, then record the transaction code here. The user is notified.`, confirmLabel: 'Mark as paid', extra: { label: 'M-Pesa transaction reference', placeholder: 'e.g. SKL4X9Q2AB', required: true }, reason: { label: 'Note (optional)' } })
    if (r && await act(() => api.post(`/admin/payouts/${p.id}/pay`, { mpesaRef: r.extra, note: r.reason || undefined }), 'Payout recorded')) { setRk((n) => n + 1); reloadBadges() }
  }
  const cols = [
    { key: 'requestedAt', label: 'Requested', sort: true, render: (p) => dt(p.requestedAt) },
    { key: 'userName', label: 'Payee', sort: true, render: (p) => <div><b>{p.businessName || p.userName}</b><div className="xs mut">{p.userName} · {p.userPhone}</div></div> },
    { key: 'amount', label: 'Amount', align: 'r', sort: true, render: (p) => <b>{kes(p.amount)}</b> },
    { key: 'method', label: 'To', render: (p) => <span className="mono">{p.method?.phone || '-'}</span> },
    { key: 'status', label: 'Status', render: (p) => <Status s={p.status} /> },
    { key: 'mpesaRef', label: 'M-Pesa ref', render: (p) => (p.mpesaRef ? <span className="mono">{p.mpesaRef}</span> : '-') },
    { key: 'act', label: '', align: 'r', noCsv: true, render: (p) => ['requested', 'approved'].includes(p.status) ? <span className="a-row" style={{ gap: 4, justifyContent: 'flex-end' }}>{b2c && <button className="a-btn sm" onClick={(e) => { e.stopPropagation(); payB2c(p) }}>Pay via M-Pesa</button>}<button className={'a-btn sm' + (b2c ? ' sec' : '')} onClick={(e) => { e.stopPropagation(); pay(p) }}>Mark paid</button></span> : <span className="mut xs">{dt(p.processedAt)}</span> },
  ]
  return <ApiTable path="/admin/payouts" columns={cols} csv="payouts" noSearch refreshKey={rk} initialFilters={{ status: 'requested' }} emptyText="No payouts in this state" emptyIcon="🎉"
    filters={[{ key: 'status', label: 'Status', options: ['requested', 'approved', 'paid', 'rejected'].map((s) => [s, human(s)]) }]} />
}

function WalletsTab() {
  const users = useApi('/admin/users', { limit: 500 })
  const cash = useApi('/admin/rider-cash', { status: 'owing' })
  const mp = useApi('/config')
  const items = users.data?.items || []
  const withBal = items.filter((u) => u.walletBalance > 0).sort((a, b) => b.walletBalance - a.walletBalance)
  const total = withBal.reduce((a, u) => a + u.walletBalance, 0)
  const partial = users.data && users.data.total > items.length
  return <>
    <div className="a-grid a-g3">
      <StatCard icon="👛" label="Wallet liabilities" value={users.data ? kes(total) : '…'} sub={partial ? `Based on the first ${items.length} of ${users.data.total} users` : 'Money owed to customers and partners'} />
      <StatCard icon="👤" label="Wallets with balance" value={users.data ? num(withBal.length) : '…'} sub={users.data && `of ${num(users.data.total)} users`} />
      <StatCard icon="📱" label="M-Pesa mode" value={mp.data?.mpesa?.mode || mp.data?.mpesaMode || 'see Settings'} sub="Credentials are never shown here" />
    </div>
    {partial && <div className="a-note">The API has no wallet summary endpoint, so liabilities are summed from the first 500 users and may be understated.</div>}
    <div className="a-grid a-g2">
      <Card title="Largest wallet balances">{users.loading && !users.data ? <Loading /> : users.error ? <ErrorBox error={users.error} /> : <HBars items={withBal.slice(0, 8).map((u) => ({ label: u.name, value: u.walletBalance }))} fmt={kes} />}</Card>
      <Card title="Cash owed by riders">
        {cash.loading && !cash.data ? <Loading /> : cash.error ? (cash.error.status === 404 ? <div className="a-note">Cash-on-delivery balances (rider_cash) are tracked by the server, but no admin endpoint exposes or settles them yet (suggested: <span className="mono">GET /admin/rider-cash</span>, <span className="mono">POST /admin/rider-cash/:id/settle</span>).</div> : <ErrorBox error={cash.error} onRetry={cash.reload} />)
          : <CashOwed data={cash.data} reload={cash.reload} />}
      </Card>
    </div>
  </>
}
function CashOwed({ data, reload }) {
  const act = useAct(), ask = useConfirm()
  const rows = data.items || []
  if (!rows.length) return <Empty icon="✅" title="No rider owes cash" />
  const settle = async (c) => { const r = await ask({ title: 'Settle cash?', message: `Confirm ${kes(c.amount)} was handed in.`, confirmLabel: 'Settle' }); if (r && await act(() => api.post(`/admin/rider-cash/${c.id}/settle`, {}), 'Settled')) reload() }
  return <LocalTable columns={[{ key: 'userName', label: 'Rider' }, { key: 'orderId', label: 'Order' }, { key: 'amount', label: 'Owes', align: 'r', render: (c) => kes(c.amount) }, { key: 'a', label: '', noCsv: true, render: (c) => <button className="a-btn sm" onClick={() => settle(c)}>Settle</button> }]} rows={rows} pageSize={8} />
}
