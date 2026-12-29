import React, { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { money } from '../lib/geo'

const TABS = [['top', '🔥 Top products'], ['new', '✨ New arrivals'], ['featured', '⭐ Featured']]
const PAGE = 20

export default function Products() {
  const [sp, setSp] = useSearchParams()
  const sort = TABS.some(([k]) => k === sp.get('sort')) ? sp.get('sort') : 'top'
  const [items, setItems] = useState([]), [more, setMore] = useState(false), [state, setState] = useState('loading'), [page, setPage] = useState(0)
  useEffect(() => { setItems([]); setPage(0) }, [sort])
  useEffect(() => {
    let off = false; setState('loading')
    api.get('/products', { sort, limit: PAGE, offset: page * PAGE }).then((r) => {
      if (off) return
      setItems((old) => (page ? [...old, ...r.filter((x) => !old.some((o) => o.id === x.id))] : r)); setMore(r.length === PAGE); setState('')
    }).catch((e) => !off && setState(e.message))
    return () => { off = true }
  }, [sort, page])
  return (
    <div className="page">
      <h1 className="h1">Products</h1>
      <div className="seg" role="group" aria-label="Sort products">{TABS.map(([k, l]) => <button key={k} className={sort === k ? 'on' : ''} aria-pressed={sort === k} onClick={() => setSp({ sort: k }, { replace: true })}>{l}</button>)}</div>
      <div className="prod-grid">
        {items.map((p) => (
          <Link key={p.id} to={p.categoryId ? `/order/${p.categoryId}?provider=${p.providerId}` : `/p/${p.providerId}`} className="card prod">
            <div className="prod-img" style={p.imageUrl ? { backgroundImage: `url(${p.imageUrl})` } : undefined} aria-hidden="true">{!p.imageUrl && '🛍️'}</div>
            <b className="prod-name">{p.name}</b><span className="muted small">{p.providerName}</span>
            <span className="prod-price">{money(p.price)}{p.unit ? <small> / {p.unit}</small> : null}</span>
          </Link>
        ))}
      </div>
      {state === 'loading' && <p className="muted center">Loading…</p>}
      {state && state !== 'loading' && <div className="err-box">{state}</div>}
      {!state && !items.length && <p className="muted center">Nothing here yet.</p>}
      {!state && more && <button className="btn ghost full" onClick={() => setPage((n) => n + 1)}>View more</button>}
    </div>
  )
}
