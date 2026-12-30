// Search the feed, see what's trending, or browse more of one kind of post.
import React, { useState } from 'react'
import { useApi } from '../api/hooks'
import { useStore } from '../lib/store'
import { useDebounced } from '../lib/hooks'
import { money } from '../lib/geo'
import { Skeleton } from './ui'
import { remember } from './SearchBox'

const isVideo = (u) => /\.(mp4|webm|mov|m3u8)(\?|$)/i.test(u || '')

function Tile({ p, i, onClick }) {
  const [bad, setBad] = useState(false)
  const media = !bad && (isVideo(p.mediaUrl) ? p.posterUrl : p.mediaUrl)
  return (
    <button type="button" className="dtile" style={{ '--i': i % 8 }} onClick={onClick}>
      {media ? <img src={media} alt="" loading="lazy" onError={() => setBad(true)} /> : <span className="dtext">{p.text || 'Video'}</span>}
      <span className="dmeta"><b>{p.provider.name}</b><span>❤️ {p.likesCount} · 💬 {p.commentsCount}{p.offerPrice != null ? ` · ${money(p.offerPrice)}` : ''}{isVideo(p.mediaUrl) ? ' · ▶' : ''}</span></span>
    </button>
  )
}

export default function Discover({ start = {}, onClose, onOpen }) {
  const { catalog, catName } = useStore()
  const [q, setQ] = useState(start.q || '')
  const [niche, setNiche] = useState(start.niche || '')
  const term = useDebounced(q.trim(), 300)
  const topics = useApi('/feed/topics')
  const res = useApi('/feed', { limit: 30, sort: term ? 'new' : niche ? 'foryou' : 'trending', q: term || undefined, niche: term ? undefined : niche || undefined }, { deps: [term, niche] })
  const cat = (catalog.categories || []).find((c) => c.id === niche)
  const rows = (res.data?.items || []).filter((p) => p.id !== start.from)
  const title = term ? `Results for “${term}”` : cat ? `${cat.emoji} More in ${catName(cat)}` : '📈 Trending now'
  return (
    <div className="discover" role="dialog" aria-modal="true" aria-label="Search the feed">
      <div className="row gap8">
        <button type="button" className="themebtn" onClick={onClose} aria-label="Back to the feed">←</button>
        <form className="search grow" role="search" onSubmit={(e) => { e.preventDefault(); remember(q); document.activeElement?.blur?.() }}>
          <span aria-hidden="true">🔎</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search posts, shops, items…" aria-label="Search the feed" enterKeyHint="search" autoFocus={!start.from && !start.q} />
        </form>
      </div>
      <div className="hscroll">
        <button type="button" className={'chip ' + (!niche && !term ? 'on' : '')} onClick={() => { setNiche(''); setQ('') }}>📈 Trending</button>
        {(topics.data || []).map((t) => <button type="button" key={t.id} className={'chip ' + (niche === t.id && !term ? 'on' : '')} onClick={() => { setNiche(t.id); setQ('') }}>{t.emoji} {t.name}</button>)}
      </div>
      <h2 className="dhead">{title}</h2>
      {res.loading && !res.data && <Skeleton h={160} n={2} />}
      {res.error && <p className="err small">{res.error.message}</p>}
      {res.data && !rows.length && <p className="muted center pad">Nothing found. Try another word or pick a topic above.</p>}
      <div className="dgrid">{rows.map((p, i) => <Tile key={p.id} p={p} i={i} onClick={() => onOpen(p, { q: term, niche })} />)}</div>
    </div>
  )
}
