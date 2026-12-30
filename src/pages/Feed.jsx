// For you: one full screen per post, swipe forever. Live sessions, videos, photos, offers and tips together.
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useStore } from '../lib/store'
import { useAuth } from '../auth/AuthProvider'
import { api } from '../api/client'
import { useSocketEvent } from '../api/hooks'
import { ago, money } from '../lib/geo'
import { Avatar, Skeleton, shareLink } from '../components/ui'
import { CommentSheet, useHearts } from '../components/Social'
import { ReactionsSheet } from '../components/Person'
import Discover from '../components/Discover'
import Marquee from '../components/Marquee'
import SmartImg from '../components/SmartImg'

const TABS = [['all', 'For you'], ['trending', '📈 Trending'], ['live', '🔴 Live'], ['following', 'Following'], ['offer', 'Offers'], ['video', 'Videos'], ['tip', 'Tips']]
const isVideoUrl = (u) => /\.(mp4|webm|mov|m3u8)(\?|$)/i.test(u || '')
const compact = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1000 ? (n / 1000).toFixed(1) + 'K' : String(n || 0))
const hue = (s) => [...String(s)].reduce((a, c) => (a + c.charCodeAt(0) * 7) % 360, 0)

// is this slide the one on screen?
function useOnScreen(ref) {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting && e.intersectionRatio > 0.6), { threshold: [0, 0.6, 1] })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [ref])
  return on
}

function Slide({ f, onChange, onComments, onReactions, onMore, muted, setMuted }) {
  const { user } = useAuth()
  const { toast, setFollow } = useStore()
  const nav = useNavigate()
  const ref = useRef(null), video = useRef(null)
  const on = useOnScreen(ref)
  const [hearts, pop] = useHearts()
  const [more, setMore] = useState(false)
  const [broken, setBroken] = useState(false)
  const { catalog, catName } = useStore()
  const niche = (catalog.categories || []).find((c) => c.id === f.niche)
  const pending = useRef(0), timer = useRef(null), lastTap = useRef(0), single = useRef(null)
  const needLogin = () => nav('/login?next=/feed')

  useEffect(() => () => clearTimeout(single.current), [])
  useEffect(() => { const v = video.current; if (!v) return; if (on) v.play?.().catch(() => {}); else { v.pause(); v.currentTime = 0 } }, [on])
  useEffect(() => { if (on) api.get(`/posts/${f.id}`).then((p) => onChange(p.id, { likesCount: p.likesCount, commentsCount: p.commentsCount, tapsCount: p.tapsCount })).catch(() => {}) }, [on]) // eslint-disable-line

  const like = async (force) => {
    if (!user) return needLogin()
    if (force && f.liked) return
    onChange(f.id, { liked: !f.liked, likesCount: f.likesCount + (f.liked ? -1 : 1) })
    try { const r = await api.post(`/posts/${f.id}/like`); onChange(f.id, r) } catch (e) { onChange(f.id, { liked: f.liked, likesCount: f.likesCount }); toast(e.message, 'err') }
  }
  // taps: every tap floats a heart; they are sent in one batch
  const tap = () => {
    pop()
    if (!user) return
    pending.current += 1
    onChange(f.id, { tapsCount: (f.tapsCount || 0) + 1 })
    clearTimeout(timer.current)
    timer.current = setTimeout(() => { const n = Math.min(50, pending.current); pending.current = 0; api.post(`/posts/${f.id}/tap`, { n }).catch(() => {}) }, 900)
  }
  // one tap pauses a video; a quick second tap likes and taps
  const onTap = () => {
    const now = Date.now()
    if (now - lastTap.current < 320) { clearTimeout(single.current); tap(); like(true) } else single.current = setTimeout(() => { const v = video.current; if (v) { if (v.paused) v.play().catch(() => {}); else v.pause() } else onMore(f) }, 320)
    lastTap.current = now
  }
  const follow = async () => {
    if (!user) return needLogin()
    try { const r = await api.post(`/follow/${f.provider.id}`); setFollow(f.provider.id, r.following); onChange(f.id, { following: r.following, followers: r.followers }) } catch (e) { toast(e.message, 'err') }
  }
  const report = async () => {
    if (!user) return needLogin()
    const reason = window.prompt('Why are you reporting this post?'); if (!reason) return
    try { await api.post(`/posts/${f.id}/report`, { reason }); toast('Reported. Thank you.', 'ok') } catch (e) { toast(e.message, 'err') }
  }
  const media = broken ? null : f.mediaUrl
  const names = [...(f.liked ? ['You'] : []), ...(f.likedBy || []).filter((p) => p.id !== user?.id).map((p) => p.name)].slice(0, 2)
  const others = Math.max(0, f.likesCount - names.length)
  return (
    <section className="slide" ref={ref} data-testid="feed-slide" style={{ '--h': hue(f.provider.id) }}>
      <div className="slide-media" onClick={onTap}>
        {media && isVideoUrl(media) ? <video ref={video} src={media} poster={f.posterUrl || undefined} loop playsInline muted={muted} preload="metadata" />
          : media ? <><div className="slide-blur" style={{ backgroundImage: `url(${media})` }} /><img className="slide-img" src={media} alt="" loading="lazy" onError={() => setBroken(true)} /></>
            : <div className="slide-text">{f.type === 'offer' && f.offerPrice != null && <b className="slide-price">{money(f.offerPrice)}</b>}<p>{f.text}</p></div>}
      </div>
      {hearts}
      {media && isVideoUrl(media) && <button type="button" className="slide-sound" onClick={() => setMuted(!muted)} aria-label={muted ? 'Turn sound on' : 'Mute'}>{muted ? '🔇' : '🔊'}</button>}
      <div className="slide-rail">
        <div className="rail-av">
          <Link to={`/p/${f.provider.id}`} aria-label={f.provider.name}><Avatar src={f.provider.logoUrl} emoji="🏪" size={48} /></Link>
          <button type="button" className={'rail-follow' + (f.following ? ' on' : '')} onClick={follow} aria-label={f.following ? 'Unfollow' : 'Follow'}>{f.following ? '✓' : '＋'}</button>
        </div>
        <button type="button" onClick={() => like()} aria-label="Like" aria-pressed={!!f.liked}><i key={String(f.liked)} className={f.liked ? 'bump' : ''}>{f.liked ? '❤️' : '🤍'}</i>{compact(f.likesCount)}</button>
        <button type="button" onClick={() => onComments(f)} aria-label="Comments"><i>💬</i>{compact(f.commentsCount)}</button>
        <button type="button" onClick={tap} aria-label="Tap to cheer"><i>👏🏾</i>{compact(f.tapsCount)}</button>
        <button type="button" onClick={() => shareLink({ title: f.provider.name, text: f.text?.slice(0, 80), url: `${location.origin}/p/${f.provider.id}` }, toast)} aria-label="Share"><i>↗️</i>Share</button>
        <button type="button" onClick={report} aria-label="Report"><i>⚑</i></button>
      </div>
      <div className="slide-info">
        {(f.items || []).length > 0 && (
          <Marquee label={`Products from ${f.provider.name}`} speed={22}>
            {f.items.map((i) => <Link key={i.id} className="shelf" to={f.categoryId ? `/order/${f.categoryId}?provider=${f.provider.id}` : `/p/${f.provider.id}`}><SmartImg src={i.imageUrl} /><span><b>{i.name}</b><em>{money(i.price)}</em></span></Link>)}
          </Marquee>
        )}
        {f.likesCount > 0 && (
          <button type="button" className="likedby" onClick={() => onReactions(f)}>
            <span className="faces">{(f.likedBy || []).map((p) => <Avatar key={p.id} src={p.avatarUrl} emoji="🙂" size={22} />)}</span>
            <span>Liked by <b>{names.join(', ') || `${f.likesCount} ${f.likesCount === 1 ? 'person' : 'people'}`}</b>{names.length > 0 && others > 0 ? ` and ${compact(others)} other${others === 1 ? '' : 's'}` : ''}</span>
          </button>
        )}
        <Link to={`/p/${f.provider.id}`}><b>{f.provider.name} {f.provider.verified && '✔'}</b></Link>
        <span className="small">{compact(f.followers)} follower{f.followers === 1 ? '' : 's'} · {ago(f.createdAt)}</span>
        {media && f.text && <p className={more ? 'full' : ''} onClick={() => setMore(!more)}>{f.text}</p>}
        <div className="row gap8">
          {f.type === 'offer' && <span className="offer-tag">OFFER{f.offerPrice != null ? ` · ${money(f.offerPrice)}` : ''}</span>}
          <Link className="btn sm slide-cta" to={f.categoryId ? `/order/${f.categoryId}?provider=${f.provider.id}` : `/p/${f.provider.id}`}>{f.categoryId ? '🛒 Order now' : 'View shop'}</Link>
          <button type="button" className="morechip" onClick={() => onMore(f)}>{niche ? `${niche.emoji} More ${catName(niche).split(' ')[0]}` : '🔎 More like this'}</button>
        </div>
      </div>
    </section>
  )
}

function LiveSlide({ s }) {
  return (
    <section className="slide live-slide" data-testid="live-slide" style={{ '--h': hue(s.provider.id) }}>
      <div className="slide-text"><span className="live-tag">● LIVE · {s.viewersNow} watching</span><Avatar src={s.provider.logoUrl} emoji="🎥" size={96} /><b style={{ fontSize: 24 }}>{s.title}</b><span>{s.provider.name}</span><Link className="btn lg" to={`/live/${s.id}`}>Join the live ▶</Link></div>
    </section>
  )
}

export default function Feed() {
  const { user } = useAuth()
  const nav = useNavigate()
  const [sp, setSp] = useSearchParams()
  const tab = sp.get('tab') || 'all'
  const niche = sp.get('niche') || '', term = sp.get('q') || '', start = sp.get('post') || ''
  const { catalog, catName } = useStore()
  const [items, setItems] = useState(null)
  const [lives, setLives] = useState([])
  const [error, setError] = useState(null)
  const [muted, setMuted] = useState(true)
  const [cFor, setCFor] = useState(null)
  const [rFor, setRFor] = useState(null)
  const [discover, setDiscover] = useState(() => (sp.get('q') && !sp.get('post') ? { q: sp.get('q') } : null))
  const at = useRef({}), cycle = useRef(0), busy = useRef(false), gen = useRef(0), sentinel = useRef(null)

  const loadLives = useCallback(() => api.get('/live').then((r) => setLives(r.items || [])).catch(() => {}), [])
  useSocketEvent('live:started', loadLives)
  useSocketEvent('live:ended', loadLives)

  const loadPage = useCallback(async (reset) => {
    if (tab === 'live' || (busy.current && !reset)) return
    busy.current = true
    const g = reset ? ++gen.current : gen.current
    if (reset) { at.current = {}; cycle.current = 0 }
    try {
      const sort = tab === 'all' && !niche && !term ? 'foryou' : tab === 'trending' ? 'trending' : undefined
      const [first, r] = await Promise.all([
        reset && start ? api.get(`/posts/${start}`).catch(() => null) : null,
        api.get('/feed', { limit: 10, ...at.current, sort, niche: niche || undefined, q: term || undefined, ...(['offer', 'video', 'tip'].includes(tab) ? { type: tab } : {}), ...(tab === 'following' ? { following: '1' } : {}) }),
      ])
      if (g !== gen.current) return
      const rows = [...(first ? [first] : []), ...r.items.filter((p) => p.id !== start || !first)].map((p) => ({ ...p, key: `${cycle.current}-${p.id}` }))
      setItems((x) => (reset ? rows : [...(x || []), ...rows.filter((p) => !(x || []).some((y) => y.key === p.key))]))
      at.current = r.nextCursor ? { cursor: r.nextCursor } : r.nextOffset ? { offset: r.nextOffset } : {}
      if (!r.nextCursor && !r.nextOffset) cycle.current += 1 // the scroll never ends: start again from the top
      setError(null)
    } catch (e) { setError(e) } finally { busy.current = false }
  }, [tab, niche, term, start])

  useEffect(() => {
    if (tab === 'following' && !user) return nav('/login?next=/feed?tab=following', { replace: true })
    setItems(null); loadPage(true); loadLives()
  }, [tab, niche, term, start, user?.id]) // eslint-disable-line

  useEffect(() => {
    const el = sentinel.current
    if (!el || !items?.length || items.length >= 200) return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) loadPage(false) }, { rootMargin: '150% 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [items?.length, loadPage])

  const change = useCallback((id, patch) => {
    setItems((x) => x?.map((y) => (y.id === id ? { ...y, ...patch } : y)))
    setCFor((c) => (c && c.id === id ? { ...c, ...patch } : c))
  }, [])
  const openMore = useCallback((f) => setDiscover({ niche: f.niche || '', from: f.id }), [])
  const show = (next) => { setDiscover(null); setSp(next, { replace: true }) }

  const slides = []
  if (tab === 'live') lives.forEach((s) => slides.push(<LiveSlide key={s.id} s={s} />))
  else (items || []).forEach((f, i) => {
    if (tab === 'all' && !niche && !term && i % 5 === 0 && lives[i / 5]) slides.push(<LiveSlide key={'l' + lives[i / 5].id} s={lives[i / 5]} />)
    slides.push(<Slide key={f.key} f={f} onChange={change} onComments={setCFor} onReactions={(p) => setRFor(p.id)} onMore={openMore} muted={muted} setMuted={setMuted} />)
  })
  const empty = tab === 'live' ? lives.length === 0 : items?.length === 0
  const cat = (catalog.categories || []).find((c) => c.id === niche)

  return (
    <div className="reel-wrap">
      <div className="reel-head">
        <div className="reel-tabs" role="tablist">{TABS.map(([k, l]) => <button type="button" role="tab" key={k} aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setSp({ tab: k }, { replace: true })}>{l}{k === 'live' && lives.length ? ` ${lives.length}` : ''}</button>)}</div>
        <button type="button" className="reel-search" aria-label="Search the feed" onClick={() => setDiscover({})}>🔎</button>
      </div>
      {(niche || term) && <button type="button" className="reel-filter" onClick={() => setSp({ tab: 'all' }, { replace: true })}>{term ? `“${term}”` : cat ? `${cat.emoji} ${catName(cat)}` : 'Filtered'} ✕</button>}
      <div className="reel" key={tab + niche + term + start}>
        {!items && !error && tab !== 'live' && <section className="slide"><div className="slide-text"><Skeleton h={220} /></div></section>}
        {error && !items && <section className="slide"><div className="slide-text"><p>{error.message}</p><button className="btn" onClick={() => loadPage(true)}>Try again</button></div></section>}
        {empty && <section className="slide"><div className="slide-text"><span style={{ fontSize: 56 }}>🎬</span><p>{tab === 'following' ? 'Follow businesses to see their posts here.' : tab === 'live' ? 'Nobody is live right now.' : 'Nothing here yet.'}</p><button className="btn" onClick={() => setSp({ tab: 'all' })}>See what’s on</button></div></section>}
        {slides}
        <div ref={sentinel} style={{ height: 1 }} />
      </div>
      {discover && <Discover start={discover} onClose={() => setDiscover(null)} onOpen={(p, f) => show({ tab: 'all', post: p.id, ...(f.q ? { q: f.q } : f.niche ? { niche: f.niche } : {}) })} />}
      {cFor && <CommentSheet post={cFor} onClose={() => setCFor(null)} onCount={(n) => change(cFor.id, { commentsCount: cFor.commentsCount + n })} />}
      {rFor && <ReactionsSheet postId={rFor} onClose={() => setRFor(null)} />}
    </div>
  )
}
