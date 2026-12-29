import React, { useState } from 'react'
import { api } from '../api/client'
import { useApi } from '../api/hooks'
import Studio from '../marketing/Studio'
import Playbook from '../marketing/Playbook'
import { uploadImage } from '../marketing/media'
import { ago, errMsg, money, useToast } from './lib'
import { Empty, ErrorBox, Loading, TextIn } from './ui'

const PLACE = { home_hero: 'Home top banner', home_mid: 'Home middle strip', explore: 'Explore page', feed: 'Feed' }
const STATUS = { pending: ['amber', 'Waiting for review'], approved: ['green', 'Approved'], rejected: ['red', 'Not approved'], cancelled: ['grey', 'Cancelled'] }

function PromoForm({ prices, items, onDone, startImage = '', startTitle = '' }) {
  const toast = useToast()
  const [f, setF] = useState({ kind: 'banner', placement: 'home_hero', title: startTitle, subtitle: '', ctaLabel: 'Order now', imageUrl: startImage, itemId: '', days: 3 })
  const [busy, setBusy] = useState(false), [up, setUp] = useState(false), [short, setShort] = useState(null), [errs, setErrs] = useState({})
  const set = (p) => setF((x) => ({ ...x, ...p }))
  const perDay = f.kind === 'featured' ? prices.prices.featured : prices.prices[f.placement]
  const total = perDay * (Number(f.days) || 0)
  const pickImage = async (e) => { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; setUp(true); try { set({ imageUrl: (await uploadImage(file)).url }) } catch (er) { toast(errMsg(er), 'err') } finally { setUp(false) } }
  const submit = async () => {
    setBusy(true); setShort(null); setErrs({})
    try {
      await api.post('/promos', { kind: f.kind, placement: f.placement, title: f.title.trim(), subtitle: f.subtitle.trim() || null, ctaLabel: f.ctaLabel.trim() || null, imageUrl: f.imageUrl || null, itemId: f.kind === 'featured' ? f.itemId || null : null, days: Number(f.days) })
      toast('Request sent. We will review it shortly.'); onDone()
    } catch (e) {
      if (e.code === 'insufficient_funds' || e.status === 402) setShort(e.fields || {}); else { setErrs(e.fields || {}); toast(errMsg(e), 'err') }
    } finally { setBusy(false) }
  }
  return (
    <div className="card stack" data-testid="promo-form">
      <b>Request a promotion</b>
      <div className="seg full"><button className={f.kind === 'banner' ? 'on' : ''} onClick={() => set({ kind: 'banner' })}>🖼 Banner</button><button className={f.kind === 'featured' ? 'on' : ''} onClick={() => set({ kind: 'featured' })}>⭐ Featured product</button></div>
      <label className="small">Where it shows
        <select value={f.placement} onChange={(e) => set({ placement: e.target.value })} aria-label="Placement">{Object.entries(PLACE).map(([k, l]) => <option key={k} value={k}>{l} · {money(prices.prices[k])}/day</option>)}</select></label>
      {f.kind === 'featured' && <label className="small">Product to feature<select value={f.itemId} onChange={(e) => set({ itemId: e.target.value })} aria-label="Product">
        <option value="">Choose…</option>{items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select>{errs.itemId && <span className="err">{errs.itemId}</span>}</label>}
      <TextIn label="Title" req value={f.title} maxLength={80} onChange={(v) => set({ title: v })} error={errs.title} placeholder="e.g. Fresh tomatoes, delivered today" />
      <TextIn label="Short line (optional)" value={f.subtitle} maxLength={160} onChange={(v) => set({ subtitle: v })} />
      <TextIn label="Button text" value={f.ctaLabel} maxLength={24} onChange={(v) => set({ ctaLabel: v })} />
      <div className="stack" style={{ gap: 4 }}><label className="pt-upl-l">Picture</label>
        {f.imageUrl && <img src={f.imageUrl} alt="" style={{ maxHeight: 140, borderRadius: 10, objectFit: 'cover' }} />}
        <input type="file" accept="image/*" aria-label="Promotion image" onChange={pickImage} disabled={up} />{up && <small>Uploading…</small>}</div>
      <TextIn label={`Days (${prices.minDays}-${prices.maxDays})`} type="number" min={prices.minDays} max={prices.maxDays} value={f.days} error={errs.days} onChange={(v) => set({ days: v })} />
      <div className="row between"><span>Total</span><b>{money(total)}</b></div>
      <small className="muted">Paid from your wallet (balance {money(prices.walletBalance)}). If we do not approve it, you are refunded.</small>
      {short && <div className="card note" role="alert"><b>Your wallet needs a top-up</b><p className="small">You need {money(Number(short.total))} but have {money(Number(short.balance))}. Add {money(Number(short.shortfall))} more.</p><a className="btn sm" href={short.topupUrl || '/wallet'}>Top up wallet</a></div>}
      <button className="btn lg full" disabled={busy || up || f.title.trim().length < 2 || (f.kind === 'featured' && !f.itemId) || !prices.enabled} onClick={submit}>{busy ? 'Sending…' : `Pay ${money(total)} and send`}</button>
      {!prices.enabled && <small className="muted">Promotions are switched off right now.</small>}
    </div>
  )
}

function Promotions({ start }) {
  const prices = useApi('/promos/prices'), list = useApi('/promos'), items = useApi('/provider/items')
  const toast = useToast()
  const [open, setOpen] = useState(!!start)
  const cancel = async (p) => { try { await api.post(`/promos/${p.id}/cancel`); toast('Cancelled and refunded'); list.reload(); prices.reload() } catch (e) { toast(errMsg(e), 'err') } }
  if (prices.error) return <ErrorBox error={prices.error} onRetry={prices.reload} />
  if (!prices.data) return <Loading />
  return (
    <div className="stack">
      {!open ? <button className="btn" onClick={() => setOpen(true)}>＋ New promotion</button> : <PromoForm prices={prices.data} items={items.data || []} startImage={start?.imageUrl} startTitle={start?.title} onDone={() => { setOpen(false); list.reload(); prices.reload() }} />}
      {!list.data ? <Loading /> : !list.data.items.length ? <Empty icon="📢" title="No promotions yet" text="Put your shop at the top of the app for a few days." /> :
        list.data.items.map((p) => { const [tone, label] = STATUS[p.status]; const ctr = p.impressions ? ((p.clicks / p.impressions) * 100).toFixed(1) + '%' : '-'
          return <div key={p.id} className="card stack" data-testid="promo-row">
            <div className="row between"><b>{p.title}</b><span className={'pt-pill ' + tone}>{label}</span></div>
            <div className="muted small">{p.kind === 'featured' ? 'Featured product' : PLACE[p.placement]} · {p.days} days · {money(p.total)} · {ago(p.createdAt)}</div>
            {p.status === 'rejected' && p.reason && <div className="small" style={{ color: 'var(--red)' }}>Reason: {p.reason}</div>}
            {p.status === 'approved' && <div className="row gap10 small"><span>👁 <b>{p.impressions}</b> views</span><span>👆 <b>{p.clicks}</b> clicks</span><span>CTR <b>{ctr}</b></span></div>}
            {p.status === 'approved' && p.endsAt && <div className="muted small">Runs until {new Date(p.endsAt).toLocaleDateString('en-KE')}</div>}
            {p.status === 'pending' && <button className="btn ghost sm" onClick={() => cancel(p)}>Cancel and refund</button>}
          </div> })}
    </div>
  )
}

export default function MarketingPage() {
  const [tab, setTab] = useState('studio'), [start, setStart] = useState(null)
  return (
    <div className="page pt-page">
      <h1 className="h1">Marketing</h1>
      <div className="seg full" role="tablist">{[['studio', '🎨 Studio'], ['promos', '📢 Promotions'], ['playbook', '📖 Playbook']].map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => { setStart(null); setTab(k) }}>{l}</button>)}</div>
      {tab === 'studio' && <><p className="muted small">Pick your products, add an offer and your own photos, then download, share, post it to the feed or run it as a banner.</p><Studio mode="shop" onPromote={(s) => { setStart(s); setTab('promos') }} /></>}
      {tab === 'promos' && <Promotions start={start} />}
      {tab === 'playbook' && <Playbook mode="shop" />}
    </div>
  )
}
