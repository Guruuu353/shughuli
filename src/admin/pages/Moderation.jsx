import React, { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../../api/client'
import { useApi } from '../../api/hooks'
import { ApiTable, Badge, Img, Loading, Modal, Page, Status, Tabs, ago, dt, human, num, useAct, useBadges, useConfirm } from '../ui'

/* ---------------- posts ---------------- */
function Posts() {
  const [rk, setRk] = useState(0), [view, setView] = useState(null)
  const act = useAct(), ask = useConfirm()
  const moderate = async (p, status) => {
    const label = { hidden: 'Hide', removed: 'Remove', active: 'Restore' }[status]
    const r = await ask({ title: `${label} this post?`, message: status === 'active' ? 'The post becomes visible in the feed again.' : 'The provider is notified with your reason.', confirmLabel: label, danger: status !== 'active', reason: status === 'active' ? undefined : { label: 'Reason (sent to provider)', required: false } })
    if (r && await act(() => api.patch('/admin/posts/' + p.id, { status, reason: r.reason || undefined }), `Post ${status === 'active' ? 'restored' : status}`)) setRk((n) => n + 1)
  }
  const pin = async (p) => { if (await act(() => api.patch('/admin/posts/' + p.id, { pinned: !p.pinned }), p.pinned ? 'Unpinned' : 'Pinned')) setRk((n) => n + 1) }
  const cols = [
    { key: 'text', label: 'Post', render: (p) => <div className="a-row"><div className="a-av" style={{ width: 44, height: 44 }}>{p.posterUrl || p.mediaUrl ? <Img src={p.posterUrl || p.mediaUrl} alt="" /> : '📝'}</div><div style={{ minWidth: 0 }}><div className="a-ellip" style={{ maxWidth: 320 }}>{p.text || <span className="mut">(no text)</span>}</div><div className="xs mut">{p.businessName} · {ago(p.createdAt)}</div></div></div> },
    { key: 'type', label: 'Type', sort: true, render: (p) => <Badge>{p.type}</Badge> },
    { key: 'status', label: 'Status', render: (p) => <>{<Status s={p.status} />}{p.pinned && <Badge tone="blue">pinned</Badge>}</> },
    { key: 'openReports', label: 'Reports', align: 'r', sort: true, render: (p) => (p.openReports > 0 ? <Badge tone="red">{p.openReports}</Badge> : 0) },
    { key: 'likesCount', label: '♥', align: 'r', sort: true }, { key: 'commentsCount', label: '💬', align: 'r', sort: true },
    { key: 'act', label: '', align: 'r', render: (p) => <div className="a-row" style={{ justifyContent: 'flex-end' }} onClick={(e) => e.stopPropagation()}>
      {p.status === 'active' ? <button className="a-btn sec sm" onClick={() => moderate(p, 'hidden')}>Hide</button> : <button className="a-btn sec sm" onClick={() => moderate(p, 'active')}>Restore</button>}
      {p.status !== 'removed' && <button className="a-btn dsec sm" onClick={() => moderate(p, 'removed')}>Remove</button>}
      <button className="a-btn ghost sm" onClick={() => pin(p)}>{p.pinned ? 'Unpin' : 'Pin'}</button></div> },
  ]
  return <><ApiTable path="/admin/posts" columns={cols} refreshKey={rk} onRow={setView} searchPlaceholder="Search post text…" emptyText="No posts"
    filters={[{ key: 'status', label: 'Status', options: [['active', 'Active'], ['hidden', 'Hidden'], ['removed', 'Removed']] }, { key: 'type', label: 'Type', options: ['video', 'offer', 'tip', 'update', 'live'].map((t) => [t, human(t)]) }]} />
    {view && <PostModal p={view} onClose={() => setView(null)} onChanged={() => setRk((n) => n + 1)} />}</>
}
function PostModal({ p, onClose, onChanged }) {
  const c = useApi(`/posts/${p.id}/comments`, { limit: 100 })
  const act = useAct(), ask = useConfirm()
  const rm = async (cm) => { const r = await ask({ title: 'Remove this comment?', message: `“${cm.text.slice(0, 120)}”`, confirmLabel: 'Remove comment', danger: true }); if (r && await act(() => api.del('/admin/post-comments/' + cm.id), 'Comment removed')) { c.reload(); onChanged() } }
  return <Modal wide title={`${human(p.type)} by ${p.businessName}`} onClose={onClose}>
    {p.mediaUrl && /\.(mp4|webm|mov)/i.test(p.mediaUrl) ? <video src={p.mediaUrl} controls style={{ width: '100%', maxHeight: 280, borderRadius: 10 }} /> : (p.mediaUrl || p.posterUrl) && <Img src={p.posterUrl || p.mediaUrl} alt="Post media" style={{ maxHeight: 260, objectFit: 'contain', borderRadius: 10 }} />}
    <p>{p.text}</p><div className="a-row"><Status s={p.status} /><span className="mut sm">{num(p.likesCount)} likes · {num(p.viewsCount)} views · {dt(p.createdAt)}</span></div>
    <b>Comments</b>
    {c.loading && !c.data ? <Loading /> : c.error ? <div className="a-note">{p.status === 'active' ? c.error.message : 'Comments are only listed for active posts.'}</div> : !c.data.items.length ? <span className="mut">No visible comments.</span> :
      c.data.items.map((cm) => <div key={cm.id} className="a-row a-between" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}><div><b className="sm">{cm.author?.name}</b> <span className="xs mut">{ago(cm.createdAt)}</span><div>{cm.text}</div></div><button className="a-btn dsec sm" onClick={() => rm(cm)}>Remove</button></div>)}
  </Modal>
}

/* ---------------- reports queue ---------------- */
function ReportsQueue() {
  const [status, setStatus] = useState('open'), [rk, setRk] = useState(0)
  const act = useAct(), ask = useConfirm()
  const { reload } = useBadges()
  const run = async (r, action) => {
    const label = { dismiss: 'Dismiss report', hide: r.commentId ? 'Hide comment' : 'Hide post', remove: r.commentId ? 'Remove comment' : 'Remove post' }[action]
    const res = await ask({ title: label + '?', message: action === 'dismiss' ? 'Nothing is hidden. All open reports on this item are closed.' : 'All open reports on this item are resolved.', confirmLabel: label, danger: action !== 'dismiss', reason: { label: 'Note' } })
    if (res && await act(() => api.post('/admin/post-reports/' + r.id, { action, note: res.reason || undefined }), 'Report resolved')) { setRk((n) => n + 1); reload() }
  }
  const cols = [
    { key: 'createdAt', label: 'Reported', sort: true, render: (r) => ago(r.createdAt) },
    { key: 'target', label: 'Content', render: (r) => <div style={{ maxWidth: 360 }}><Badge>{r.commentId ? 'comment' : 'post'}</Badge> <Status s={r.commentId ? r.commentStatus : r.postStatus} /><div className="sm a-ellip">{r.commentId ? r.commentText : r.postText}</div><div className="xs mut">{r.businessName}</div></div> },
    { key: 'reason', label: 'Reason', render: (r) => <div style={{ maxWidth: 260 }}>{r.reason}<div className="xs mut">by {r.reporterName}</div></div> },
    { key: 'status', label: 'Status', render: (r) => <><Status s={r.status} />{r.resolution && <div className="xs mut">{r.resolution}</div>}</> },
    { key: 'act', label: '', align: 'r', render: (r) => r.status === 'open' ? <div className="a-row" style={{ justifyContent: 'flex-end' }}><button className="a-btn sec sm" onClick={() => run(r, 'dismiss')}>Dismiss</button><button className="a-btn sec sm" onClick={() => run(r, 'hide')}>Hide</button><button className="a-btn dsec sm" onClick={() => run(r, 'remove')}>Remove</button></div> : null },
  ]
  return <><div className="a-row"><div className="a-seg">{[['open', 'Open'], ['actioned', 'Actioned'], ['dismissed', 'Dismissed']].map(([v, l]) => <button key={v} className={status === v ? 'on' : ''} onClick={() => setStatus(v)}>{l}</button>)}</div></div>
    <ApiTable key={status} path="/admin/post-reports" params={{ status }} columns={cols} refreshKey={rk} noSearch emptyText={status === 'open' ? 'No open reports' : 'Nothing here'} emptyIcon="🎉" /></>
}

export default function Moderation() {
  const [sp, setSp] = useSearchParams()
  const tab = sp.get('tab') || 'reports'
  const { stats } = useBadges()
  return (
    <Page title="Feed moderation" sub="Review reported content, hide or remove posts and comments">
      <Tabs value={tab} onChange={(t) => setSp({ tab: t })} tabs={[{ id: 'reports', label: 'Reports queue', count: stats?.openPostReports || undefined }, { id: 'posts', label: 'All posts' }]} />
      {tab === 'posts' ? <Posts /> : <ReportsQueue />}
    </Page>
  )
}
