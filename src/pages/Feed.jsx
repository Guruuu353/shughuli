import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useStore } from '../lib/store'
import { useAuth } from '../auth/AuthProvider'
import { api } from '../api/client'
import { ago, money } from '../lib/geo'
import { Avatar, BannerCard, Empty, ErrorBox, Sheet, Skeleton, shareLink } from '../components/ui'

const TABS = [['all', 'For you'], ['live', '🔴 Live'], ['offer', 'Offers'], ['video', 'Videos'], ['tip', 'Tips'], ['following', 'Following']]
const isVideoUrl = (u) => /\.(mp4|webm|mov|m3u8)(\?|$)/i.test(u || '')

function Comments({ post, onCount }) {
  const { user } = useAuth()
  const { toast } = useStore()
  const nav = useNavigate()
  const [items, setItems] = useState(null)
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  useEffect(() => { api.get(`/posts/${post.id}/comments`, { limit: 50 }).then((r) => setItems(r.items)).catch((e) => setErr(e.message)) }, [post.id])
  const send = async (e) => {
    e.preventDefault()
    if (!user) return nav('/login?next=/feed')
    try { const c = await api.post(`/posts/${post.id}/comments`, { text }); setItems((x) => [...(x || []), c]); setText(''); onCount(1) } catch (e2) { toast(e2.message, 'err') }
  }
  const report = async (c) => {
    if (!user) return nav('/login?next=/feed')
    const reason = window.prompt('What is wrong with this comment?'); if (!reason) return
    try { await api.post(`/posts/${post.id}/report`, { reason, commentId: c.id }); toast('Reported. Thank you.', 'ok') } catch (e) { toast(e.message, 'err') }
  }
  return (
    <div className="comments">
      {!items && !err && <Skeleton h={30} n={2} r={8} />}
      {err && <p className="err small">{err}</p>}
      {items?.length === 0 && <p className="muted small">No comments yet. Be the first.</p>}
      {(items || []).map((c) => <div key={c.id} className="small cmt"><b>{c.author.name}</b> {c.text} <span className="muted">· {ago(c.createdAt)}</span> <button className="linkbtn" onClick={() => report(c)} aria-label="Report comment">⚑</button></div>)}
      <form className="row gap8" onSubmit={send}><input value={text} onChange={(e) => setText(e.target.value)} placeholder={user ? 'Add a comment…' : 'Sign in to comment'} maxLength={500} aria-label="Comment" required /><button className="btn sm">Post</button></form>
    </div>
  )
}

function Post({ f, onChange }) {
  const { user } = useAuth()
  const { toast, setFollow } = useStore()
  const nav = useNavigate()
  const [showC, setShowC] = useState(false)
  const needLogin = () => nav(`/login?next=${encodeURIComponent('/feed')}`)
  const like = async () => {
    if (!user) return needLogin()
    onChange({ ...f, liked: !f.liked, likesCount: f.likesCount + (f.liked ? -1 : 1) })
    try { const r = await api.post(`/posts/${f.id}/like`); onChange({ ...f, liked: r.liked, likesCount: r.likesCount }) } catch (e) { onChange(f); toast(e.message, 'err') }
  }
  const follow = async () => {
    if (!user) return needLogin()
    try { const r = await api.post(`/follow/${f.provider.id}`); setFollow(f.provider.id, r.following); onChange({ ...f, following: r.following }) } catch (e) { toast(e.message, 'err') }
  }
  const report = async () => {
    if (!user) return needLogin()
    const reason = window.prompt('Why are you reporting this post?'); if (!reason) return
    try { await api.post(`/posts/${f.id}/report`, { reason }); toast('Reported. Thank you.', 'ok') } catch (e) { toast(e.message, 'err') }
  }
  return (
    <div className="card post">
      <div className="row gap10">
        <Link to={`/p/${f.provider.id}`} className="row gap10 grow"><Avatar src={f.provider.logoUrl} emoji="🏪" /><div className="grow"><b>{f.provider.name} {f.provider.verified && <span className="tick">✔</span>}</b><div className="muted small">{ago(f.createdAt)} · {f.type}</div></div></Link>
        {f.type === 'offer' && <span className="chip sm on">OFFER{f.offerPrice != null ? ` · ${money(f.offerPrice)}` : ''}</span>}
        <button className={'btn sm ' + (f.following ? '' : 'ghost')} onClick={follow}>{f.following ? '✓ Following' : '＋ Follow'}</button>
      </div>
      {f.text && <p>{f.text}</p>}
      {f.mediaUrl && (isVideoUrl(f.mediaUrl)
        ? <video className="vid" src={f.mediaUrl} poster={f.posterUrl || undefined} controls playsInline preload="none" />
        : <img className="vid" src={f.mediaUrl} alt="" loading="lazy" />)}
      <div className="row between actions">
        <button onClick={like} className={f.liked ? 'liked' : ''} aria-pressed={!!f.liked} aria-label="Like">{f.liked ? '❤️' : '🤍'} {f.likesCount}</button>
        <button onClick={() => setShowC(!showC)} aria-expanded={showC}>💬 {f.commentsCount}</button>
        <button onClick={() => shareLink({ title: f.provider.name, text: f.text?.slice(0, 80), url: `${location.origin}/p/${f.provider.id}` }, toast)} aria-label="Share">↗</button>
        <button onClick={report} aria-label="Report">⚑</button>
        <Link className="btn sm" to={f.categoryId ? `/order/${f.categoryId}?provider=${f.provider.id}` : `/p/${f.provider.id}`}>{f.categoryId ? 'Order' : 'View'}</Link>
      </div>
      {showC && <Comments post={f} onCount={(n) => onChange({ ...f, commentsCount: f.commentsCount + n })} />}
    </div>
  )
}

export default function Feed() {
  const { user } = useAuth()
  const nav = useNavigate()
  const [sp, setSp] = useSearchParams()
  const tab = sp.get('tab') || 'all'
  const [items, setItems] = useState(null)
  const [cursor, setCursor] = useState(null)
  const [error, setError] = useState(null)
  const [more, setMore] = useState(false)
  const [banner, setBanner] = useState(null)
  const load = (c) => {
    const params = { limit: 15, cursor: c || undefined, ...(['offer', 'video', 'tip'].includes(tab) ? { type: tab } : {}), ...(tab === 'following' ? { following: '1' } : {}) }
    return api.get('/feed', params)
  }
  useEffect(() => {
    if (tab === 'live') return nav('/live', { replace: true })
    if (tab === 'following' && !user) return nav('/login?next=/feed?tab=following', { replace: true })
    let off = false
    setItems(null); setError(null)
    load().then((r) => { if (!off) { setItems(r.items); setCursor(r.nextCursor) } }).catch((e) => { if (!off) setError(e) })
    return () => { off = true }
  }, [tab, user?.id]) // eslint-disable-line
  useEffect(() => { api.get('/banners', { placement: 'feed' }).then((r) => setBanner(r.items[0] || null)).catch(() => {}) }, [])
  const loadMore = async () => { setMore(true); try { const r = await load(cursor); setItems((x) => [...x, ...r.items]); setCursor(r.nextCursor) } catch (e) { setError(e) } finally { setMore(false) } }
  const setTab = (k) => { const n = new URLSearchParams(sp); n.set('tab', k); setSp(n, { replace: true }) }
  return (
    <div className="page">
      <h1 className="h1">Feed</h1>
      <div className="hscroll chips-row" role="group">{TABS.map(([k, l]) => <button key={k} className={'chip ' + (tab === k ? 'on' : '')} onClick={() => setTab(k)}>{l}</button>)}</div>
      <ErrorBox error={error} onRetry={() => setTab(tab)} />
      {!items && !error && <Skeleton h={220} n={2} />}
      {items?.length === 0 && <Empty emoji="🎬" text={tab === 'following' ? 'Follow providers to see their posts here.' : 'Nothing here yet.'} />}
      <div className="stack post-col">
        {(items || []).map((f, i) => (<React.Fragment key={f.id}><Post f={f} onChange={(n) => setItems((x) => x.map((y) => (y.id === f.id ? n : y)))} />{i === 2 && banner && <BannerCard b={banner} onClick={(b) => api.post(`/banners/${b.id}/click`).catch(() => {})} />}</React.Fragment>))}
      </div>
      {cursor && <button className="btn ghost full" onClick={loadMore} disabled={more}>{more ? 'Loading…' : 'Load more'}</button>}
    </div>
  )
}
