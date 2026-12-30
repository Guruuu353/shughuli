import React, { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../lib/store'
import { useAuth } from '../auth/AuthProvider'
import { useApi } from '../api/hooks'
import { api } from '../api/client'
import { haversine, money, ago, waLink } from '../lib/geo'
import { useConfig } from '../auth/AuthProvider'
import { Avatar, Empty, ErrorBox, Skeleton, Stars, shareLink, whatsappShare } from '../components/ui'
import MapView from '../components/MapView'
import Marquee from '../components/Marquee'
import SmartImg from '../components/SmartImg'
import { Reveal } from '../components/Reveal'

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const todayHours = (h) => { const d = h?.[DAYS[new Date().getDay()]]; return d ? (d.closed ? 'Closed today' : `${d.open}–${d.close}`) : null }

export function PostCard({ f, compact }) {
  return <div className="card small">{f.text}<div className="muted">{ago(f.createdAt)} · ❤️ {f.likesCount} · 💬 {f.commentsCount}</div></div>
}

export default function ProviderPage() {
  const { id } = useParams()
  const nav = useNavigate()
  const { user } = useAuth()
  const cfg = useConfig()
  const { here, catalog, catName, cat: catOf, favs, toggleFav, follows, setFollow, toast } = useStore()
  const prov = useApi(`/providers/${id}`, undefined, { deps: [id] })
  const reviews = useApi(`/providers/${id}/reviews`, { limit: 50 }, { deps: [id] })
  const feed = useApi('/feed', { limit: 50 })
  const [fBusy, setFBusy] = useState(false)
  const [group, setGroup] = useState('')
  const p = prov.data

  if (prov.loading && !p) return <div className="page"><Skeleton h={180} /><Skeleton h={90} n={3} /></div>
  if (prov.error) return <div className="page"><button className="back" onClick={() => nav(-1)}>← Back</button>{prov.error.status === 404 ? <Empty text="Provider not found." /> : <ErrorBox error={prov.error} onRetry={prov.reload} />}</div>
  if (!p) return null

  const km = p.lat != null ? haversine(here, p) : null
  const following = follows.includes(p.id)
  const posts = (feed.data?.items || []).filter((f) => f.provider?.id === p.id)
  const rv = reviews.data?.items || []
  const dist = [5, 4, 3, 2, 1].map((s) => [s, rv.filter((r) => r.rating === s).length])
  const maxD = Math.max(1, ...dist.map((d) => d[1]))
  const orderable = !['rider', 'mover'].includes(p.type)
  const url = `${window.location.origin}/p/${p.id}`
  const phone = p.phone || cfg?.support?.phone
  const hrs = todayHours(p.hours)
  const toggleFollow = async () => {
    if (!user) return nav(`/login?next=${encodeURIComponent('/p/' + p.id)}`)
    setFBusy(true)
    try { const r = await api.post(`/follow/${p.id}`); setFollow(p.id, r.following); toast(r.following ? `Following ${p.businessName}` : 'Unfollowed', 'ok') } catch (e) { toast(e.message, 'err') } finally { setFBusy(false) }
  }
  const book = (c) => (orderable ? `/order/${c}?provider=${p.id}` : `/order/${c}`)
  const groups = (p.items || [])
  const shown = groups.filter((g) => !group || g.group === group)

  return (
    <div className="page">
      <button className="back" onClick={() => nav(-1)}>← Back</button>
      {p.coverUrl && <div className="cover" style={{ backgroundImage: `url(${p.coverUrl})` }} role="img" aria-label="" />}
      <div className="card prov-head">
        <Avatar src={p.logoUrl} emoji={catOf(p.categories?.[0])?.emoji} cls="lg" />
        <h1 className="h1">{p.businessName} {p.verified && <span className="tick" title="Verified">✔</span>}</h1>
        <div className="row center gap6">{p.ratingCount > 0 ? <><Stars value={p.rating} size={16} /> <b>{Number(p.rating).toFixed(1)}</b> <span className="muted">· {p.ratingCount} reviews · {p.jobsDone} jobs</span></> : <span className="muted">New on Shughuli</span>}</div>
        {p.description && <p className="muted">{p.description}</p>}
        <div className="kv">
          <div><b>{km != null ? km.toFixed(1) + ' km' : '—'}</b><span>from you</span></div>
          <div><b>{p.acceptingOrders ? 'Open' : 'Closed'}</b><span>{hrs || 'status'}</span></div>
          <div><b>{p.fromPrice != null ? money(p.fromPrice) : '—'}</b><span>from</span></div>
          <div><b>{p.tier}</b><span>tier</span></div>
        </div>
        <div className="row gap8 wrap">
          <button className={'btn sm ' + (following ? '' : 'ghost')} onClick={toggleFollow} disabled={fBusy}>{following ? '✓ Following' : '＋ Follow'}</button>
          <button className="btn sm ghost" onClick={() => shareLink({ title: p.businessName, text: `${p.businessName} on Shughuli`, url }, toast)}>↗ Share</button>
          <a className="btn sm ghost" href={whatsappShare(`${p.businessName} on Shughuli`, url)} target="_blank" rel="noreferrer">WhatsApp share</a>
          {user && <button className={'btn sm ghost'} onClick={() => toggleFav(p.id)}>{favs.includes(p.id) ? '★ Saved' : '☆ Save'}</button>}
        </div>
      </div>

      {orderable && p.acceptingOrders && (
        <div className="stack">{(p.categories || []).filter((c) => catOf(c)).map((cid) => { const c = catOf(cid); return (
          <div key={cid} className="card row between"><div><b>{c.emoji} {catName(c)}</b></div><Link className="btn sm" to={book(cid)}>Book</Link></div>) })}</div>
      )}
      {!p.acceptingOrders && <div className="card note"><b>Not taking orders right now</b><p className="small">{hrs || 'Check back later.'}</p></div>}

      {groups.length > 0 && (
        <>
          <div className="section-h"><h2>Items & prices</h2></div>
          {groups.length > 1 && <Marquee label="Item groups"><button className={'chip ' + (!group ? 'on' : '')} onClick={() => setGroup('')}>All</button>{groups.map((g) => <button key={g.group} className={'chip ' + (group === g.group ? 'on' : '')} onClick={() => setGroup(g.group)}>{g.group}</button>)}</Marquee>}
          {shown.map((g) => (
            <div key={g.group} className="menu-group"><div className="gh">{g.group}</div>
              {g.items.map((i, n) => (
                <Reveal key={i.id} i={n}>
                  <Link className="item shop-item" to={book(i.categoryId || p.categories?.[0] || 'shopping')}>
                    {i.media?.[0]?.url && <SmartImg src={i.media[0].url} className="item-img" />}
                    <div className="grow"><b>{i.name}</b>{i.description && <div className="small muted">{i.description}</div>}<div className="small muted">{i.unit}</div></div>
                    <b className="green">{i.price != null ? money(i.price) : 'ask'}</b>
                  </Link>
                </Reveal>
              ))}
            </div>
          ))}
        </>
      )}

      <div className="section-h"><h2>Location</h2></div>
      {p.lat != null && <MapView height={160} center={p} zoom={14} fitKey={p.id} markers={[{ lat: p.lat, lng: p.lng, emoji: catOf(p.categories?.[0])?.emoji || '🏪', label: p.businessName }]} />}
      <p className="small muted">{[p.address, p.landmark].filter(Boolean).join(' · ')}{p.hours && ` · Today ${hrs || ''}`}</p>

      {(p.gallery || []).length > 0 && <div className="hscroll">{p.gallery.map((g, i) => <img key={i} src={g} alt="" className="gal" loading="lazy" />)}</div>}

      {posts.length > 0 && (<><div className="section-h"><h2>Latest from {p.businessName.split(' ')[0]}</h2><Link to="/feed">Feed</Link></div><div className="stack">{posts.map((f) => <PostCard key={f.id} f={f} />)}</div></>)}

      <div className="section-h"><h2>Reviews</h2></div>
      {reviews.loading && !reviews.data && <Skeleton h={70} n={2} />}
      {rv.length === 0 && !reviews.loading && <p className="muted small">No reviews yet. Order and be the first to rate.</p>}
      {rv.length > 0 && (
        <div className="card dist">
          <div className="center"><b style={{ fontSize: 30 }}>{Number(reviews.data.rating).toFixed(1)}</b><div><Stars value={reviews.data.rating} /></div><span className="muted small">{reviews.data.count} reviews</span></div>
          <div className="grow">{dist.map(([s, n]) => <div key={s} className="drow"><span>{s}★</span><div className="bar"><i style={{ width: (n / maxD) * 100 + '%' }} /></div><span>{n}</span></div>)}</div>
        </div>
      )}
      <div className="stack">{rv.map((r) => (
        <div key={r.id} className="card small"><div className="row between"><b>{r.author}</b><Stars value={r.rating} /></div>{r.comment && <p>{r.comment}</p>}{r.reply && <div className="pill-note"><b>Reply:</b> {r.reply}</div>}<span className="muted">{ago(r.createdAt)}</span></div>
      ))}</div>

      <div className="row gap8">
        {phone && <a className="btn ghost grow" href={`tel:${phone}`}>📞 Call</a>}
        <a className="btn ghost grow" href={waLink(p.whatsapp || phone, 'Hi ' + p.businessName)} target="_blank" rel="noreferrer">💬 WhatsApp</a>
        {orderable && p.acceptingOrders && <button className="btn grow" onClick={() => nav(book(p.categories?.[0] || 'anything'))}>Book now</button>}
      </div>
    </div>
  )
}
