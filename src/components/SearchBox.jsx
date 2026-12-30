// Search with suggestions as you type: recent searches, errands, items, shops and places.
import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import { useApi } from '../api/hooks'
import { useDebounced } from '../lib/hooks'
import { suggest, PLACE_ERRAND } from '../lib/suggest'
import { money } from '../lib/geo'

const KEY = 'shughuli.searches'
const recent = () => { try { return JSON.parse(localStorage.getItem(KEY)) || [] } catch { return [] } }
export const remember = (t) => { const v = t.trim(); if (v.length < 2) return; try { localStorage.setItem(KEY, JSON.stringify([v, ...recent().filter((x) => x.toLowerCase() !== v.toLowerCase())].slice(0, 6))) } catch { /* private mode */ } }
const POPULAR = ['groceries', 'laundry', 'gaswater', 'parcels', 'fastfood', 'pharmacy']

export default function SearchBox({ value, onChange, onSubmit, places = true }) {
  const { t, catalog, catName } = useStore()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const term = useDebounced(value.trim(), 300)
  const found = useApi('/search', { q: term }, { skip: !open || term.length < 2, deps: [term, open] })
  const near = useApi('/places/search', { q: term, providers: '0', limit: 5 }, { skip: !open || !places || term.length < 2, deps: [term, open] })
  const cats = catalog.categories || []
  const typed = value.trim()

  const go = (to) => { remember(value); setOpen(false); document.activeElement?.blur?.(); nav(to) }
  const rows = []
  const add = (key, icon, title, sub, to) => rows.push({ key, icon, title, sub, to })
  if (typed.length < 2) {
    recent().forEach((r) => rows.push({ key: 'r' + r, icon: '🕘', title: r, sub: 'Recent search', term: r }))
    POPULAR.map((id) => cats.find((c) => c.id === id)).filter(Boolean).forEach((c) => add('p' + c.id, c.emoji, catName(c), 'Popular errand', `/order/${c.id}`))
  } else {
    suggest(typed, cats).forEach((c) => add('c' + c.id, c.emoji, catName(c), 'Book this errand', `/order/${c.id}`))
    if (term.length >= 2) {
      ;(found.data?.providers || []).slice(0, 4).forEach((p) => add('s' + p.id, '🏪', p.businessName, 'Shop', `/p/${p.id}`))
      ;(found.data?.items || []).slice(0, 5).forEach((i) => add('i' + i.id, '🏷️', i.name, `${i.providerName}${i.price != null ? ' · ' + money(i.price) : ''}`, `/p/${i.providerId}`))
      ;(near.data?.items || []).filter((p) => p.source === 'place').slice(0, 4).forEach((p) => add('l' + p.id, '📍', p.name, `${p.areaName || p.kind} · send a rider`, `/order/${PLACE_ERRAND[p.kind] || 'anything'}?place=${p.id}`))
    }
    add('all', '🔎', `Search for “${typed}”`, 'Shops and items', `/explore?q=${encodeURIComponent(typed)}`)
    add('feed', '🎬', `“${typed}” in the feed`, 'Posts, offers and videos', `/feed?q=${encodeURIComponent(typed)}`)
  }

  return (
    <div className="searchbox" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
      <form className="search" role="search" onSubmit={(e) => { e.preventDefault(); remember(value); setOpen(false); onSubmit?.(typed) }}>
        <span aria-hidden="true">🔎</span>
        <input value={value} onChange={(e) => { onChange(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)} placeholder={t('search')} aria-label="Search" autoComplete="off" enterKeyHint="search" />
        {value && <button type="button" className="clear" aria-label="Clear search" onClick={() => onChange('')}>✕</button>}
      </form>
      {open && rows.length > 0 && (
        <div className="drop" aria-label="Suggestions">
          {rows.map((r, i) => (
            <button type="button" key={r.key} style={{ '--i': i }} onMouseDown={(e) => e.preventDefault()} onClick={() => (r.term ? onChange(r.term) : go(r.to))}>
              <span aria-hidden="true">{r.icon}</span><span className="grow"><b>{r.title}</b><small>{r.sub}</small></span><span aria-hidden="true">›</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
