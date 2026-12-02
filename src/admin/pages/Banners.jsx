import React, { useState } from 'react'
import { api } from '../../api/client'
import { useApi } from '../../api/hooks'
import { Badge, BarChart, Card, Empty, ErrorBox, Field, Loading, Modal, Page, Status, Switch, dt, human, num, useAct, useConfirm, useToast } from '../ui'

const PLACEMENTS = [['home_hero', 'Home hero'], ['home_mid', 'Home middle'], ['explore', 'Explore'], ['feed', 'Feed'], ['checkout', 'Checkout']]
const BSTATUS = ['draft', 'pending', 'active', 'paused', 'ended', 'rejected']

/* ---------------- banners ---------------- */
const preview = (b) => ({ background: b.imageUrl ? `linear-gradient(rgba(0,0,0,.35),rgba(0,0,0,.45)), url(${b.imageUrl}) center/cover` : b.bg || 'linear-gradient(135deg,#0B6B4B,#064230)' })
function BannerPreview({ b }) {
  return <div className="a-banner-prev" style={preview(b)}><b style={{ fontSize: 18 }}>{b.title || 'Banner title'}</b>{b.subtitle && <span style={{ opacity: .9 }}>{b.subtitle}</span>}{b.ctaLabel && <span className="cta">{b.ctaLabel}</span>}</div>
}
const ctr = (b) => (b.impressions ? ((b.clicks / b.impressions) * 100).toFixed(1) + '%' : '-')

function Banners() {
  const [pl, setPl] = useState(''), [st, setSt] = useState('')
  const { data, error, loading, reload } = useApi('/admin/banners', { placement: pl, status: st })
  const [edit, setEdit] = useState(null)
  const act = useAct(), ask = useConfirm()
  const items = data?.items || []
  const tot = items.reduce((a, b) => ({ i: a.i + b.impressions, c: a.c + b.clicks }), { i: 0, c: 0 })
  const toggle = async (b) => { if (await act(() => api.patch('/admin/banners/' + b.id, { status: b.status === 'active' ? 'paused' : 'active' }), b.status === 'active' ? 'Banner paused' : 'Banner activated')) reload() }
  const del = async (b) => { const r = await ask({ title: 'Delete banner?', message: `“${b.title}” and its statistics will be removed permanently.`, confirmLabel: 'Delete', danger: true }); if (r && await act(() => api.del('/admin/banners/' + b.id), 'Banner deleted')) reload() }
  return <>
    <div className="a-row a-wrap">
      <select style={{ width: 'auto' }} value={pl} onChange={(e) => setPl(e.target.value)} aria-label="Placement"><option value="">All placements</option>{PLACEMENTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      <select style={{ width: 'auto' }} value={st} onChange={(e) => setSt(e.target.value)} aria-label="Status"><option value="">All statuses</option>{BSTATUS.map((s) => <option key={s} value={s}>{human(s)}</option>)}</select>
      <span className="mut sm">{items.length} banners · {num(tot.i)} impressions · {num(tot.c)} clicks · CTR {tot.i ? ((tot.c / tot.i) * 100).toFixed(1) + '%' : '-'}</span>
      <button className="a-btn" style={{ marginLeft: 'auto' }} onClick={() => setEdit({})}>+ New banner</button>
    </div>
    {loading && !data ? <Loading /> : error && !data ? <ErrorBox error={error} onRetry={reload} /> : !items.length ? <Card><Empty icon="🖼️" title="No banners">Create one to promote offers across the app.</Empty></Card> :
      <div className="a-grid a-g3">{items.map((b) => (
        <Card key={b.id} pad={false}>
          <div style={{ padding: 12 }}><BannerPreview b={b} /></div>
          <div className="body" style={{ paddingTop: 0 }}>
            <div className="a-row a-between"><div className="a-row a-wrap" style={{ gap: 4 }}><Status s={b.status} /><Badge>{PLACEMENTS.find((p) => p[0] === b.placement)?.[1]}</Badge></div><Switch on={b.status === 'active'} onChange={() => toggle(b)} label={`Active: ${b.title}`} /></div>
            <div className="a-row sm" style={{ margin: '10px 0', justifyContent: 'space-between' }}><span><b>{num(b.impressions)}</b> <span className="mut">views</span></span><span><b>{num(b.clicks)}</b> <span className="mut">clicks</span></span><span><b>{ctr(b)}</b> <span className="mut">CTR</span></span></div>
            <div className="xs mut">{b.startsAt ? dt(b.startsAt) : 'Starts now'} → {b.endsAt ? dt(b.endsAt) : 'no end date'}</div>
            <div className="a-row" style={{ marginTop: 10 }}><button className="a-btn sec sm" onClick={() => setEdit(b)}>Edit</button><button className="a-btn dsec sm" onClick={() => del(b)}>Delete</button></div>
          </div>
        </Card>))}</div>}
    {edit && <BannerModal b={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload() }} />}
  </>
}

const toLocal = (iso) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '')
const toIso = (l) => (l ? new Date(l).toISOString() : null)
function BannerModal({ b, onClose, onSaved }) {
  const isNew = !b.id
  const [f, setF] = useState({ title: b.title || '', subtitle: b.subtitle || '', placement: b.placement || 'home_hero', imageUrl: b.imageUrl || '', bg: b.bg || 'linear-gradient(135deg,#0B6B4B,#064230)', ctaLabel: b.ctaLabel || '', linkUrl: b.linkUrl || '', startsAt: toLocal(b.startsAt), endsAt: toLocal(b.endsAt), sort: b.sort ?? 0, status: b.status || 'active', pricePaid: b.pricePaid ?? 0, areaIds: b.areaIds || [], categoryIds: b.categoryIds || [] })
  const [errs, setErrs] = useState({}), [busy, setBusy] = useState(false), [up, setUp] = useState(false)
  const toast = useToast()
  const areas = useApi('/areas'), cats = useApi('/categories')
  const detail = useApi(isNew ? null : '/admin/banners/' + b.id, undefined, { skip: isNew })
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const upload = async (file) => { if (!file) return; setUp(true); try { const r = await api.upload(file, 'image'); setF((s) => ({ ...s, imageUrl: r.url })); toast.ok('Image uploaded') } catch (e) { toast.err(e) } finally { setUp(false) } }
  const multi = (k) => (e) => setF((s) => ({ ...s, [k]: [...e.target.selectedOptions].map((o) => o.value) }))
  const save = async () => {
    const er = {}
    if (!f.title.trim()) er.title = 'Title is required'
    if (f.startsAt && f.endsAt && f.endsAt <= f.startsAt) er.endsAt = 'End must be after start'
    if (f.linkUrl && !/^(https?:\/\/|\/)/.test(f.linkUrl)) er.linkUrl = 'Use a full https:// URL or an in-app path like /explore'
    setErrs(er); if (Object.keys(er).length) return
    const body = { title: f.title.trim(), subtitle: f.subtitle.trim() || null, placement: f.placement, imageUrl: f.imageUrl || null, bg: f.bg || null, ctaLabel: f.ctaLabel.trim() || null, linkUrl: f.linkUrl.trim() || null, startsAt: toIso(f.startsAt), endsAt: toIso(f.endsAt), sort: Number(f.sort) || 0, status: f.status, pricePaid: Number(f.pricePaid) || 0, areaIds: f.areaIds, categoryIds: f.categoryIds }
    setBusy(true)
    try { isNew ? await api.post('/admin/banners', body) : await api.patch('/admin/banners/' + b.id, body); toast.ok(isNew ? 'Banner created' : 'Banner saved'); onSaved() }
    catch (e) { toast.err(e); if (e.fields) setErrs(e.fields) } finally { setBusy(false) }
  }
  const daily = (detail.data?.daily || []).slice().reverse()
  return (
    <Modal wide title={isNew ? 'New banner' : 'Edit banner'} onClose={onClose} footer={<><button className="a-btn sec" onClick={onClose}>Cancel</button><button className="a-btn" disabled={busy} onClick={save}>{busy ? 'Saving…' : isNew ? 'Create banner' : 'Save changes'}</button></>}>
      <BannerPreview b={f} />
      <div className="a-form">
        <Field label="Title" error={errs.title} className="full"><input value={f.title} onChange={set('title')} maxLength={120} /></Field>
        <Field label="Subtitle" className="full"><input value={f.subtitle} onChange={set('subtitle')} maxLength={200} /></Field>
        <Field label="Placement"><select value={f.placement} onChange={set('placement')}>{PLACEMENTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        <Field label="Status"><select value={f.status} onChange={set('status')}>{BSTATUS.map((s) => <option key={s} value={s}>{human(s)}</option>)}</select></Field>
        <Field label="CTA label"><input value={f.ctaLabel} onChange={set('ctaLabel')} maxLength={40} placeholder="Book a pickup" /></Field>
        <Field label="CTA link" error={errs.linkUrl} hint="In-app path (/order/laundry) or https URL"><input value={f.linkUrl} onChange={set('linkUrl')} placeholder="/explore" /></Field>
        <Field label="Starts"><input type="datetime-local" value={f.startsAt} onChange={set('startsAt')} /></Field>
        <Field label="Ends" error={errs.endsAt} hint="Leave empty to run until paused"><input type="datetime-local" value={f.endsAt} onChange={set('endsAt')} /></Field>
        <Field label="Image" className="full" hint="Optional. JPG/PNG/WebP. Without an image the background gradient is used.">
          <div className="a-row"><input type="file" accept="image/*" onChange={(e) => upload(e.target.files[0])} disabled={up} aria-label="Upload banner image" />{up && <span className="sm mut">Uploading…</span>}{f.imageUrl && <button className="a-btn dsec sm" onClick={() => setF((s) => ({ ...s, imageUrl: '' }))}>Remove</button>}</div></Field>
        <Field label="Background (CSS)" className="full"><input value={f.bg} onChange={set('bg')} /></Field>
        <Field label="Sort order" hint="Lower shows first"><input type="number" value={f.sort} onChange={set('sort')} /></Field>
        <Field label="Price paid (KES)"><input type="number" min="0" value={f.pricePaid} onChange={set('pricePaid')} /></Field>
        <Field label="Target areas" hint="None selected = everywhere (Ctrl/Cmd-click)"><select multiple size={4} value={f.areaIds} onChange={multi('areaIds')}>{(areas.data || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
        <Field label="Target categories" hint="None selected = all"><select multiple size={4} value={f.categoryIds} onChange={multi('categoryIds')}>{(cats.data || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      </div>
      {!isNew && <div><b className="sm">Performance</b> <span className="mut sm">{num(b.impressions)} views · {num(b.clicks)} clicks · CTR {ctr(b)}</span>
        {daily.length > 1 && <BarChart labels={daily.map((d) => String(d.day).slice(5, 10))} series={[{ name: 'Impressions', values: daily.map((d) => d.impressions) }, { name: 'Clicks', values: daily.map((d) => d.clicks) }]} height={160} label="Banner impressions and clicks per day" />}</div>}
    </Modal>
  )
}
export default function BannersPage() {
  return <Page title="Banners" sub="Promotional banners shown across the app: schedule, target, and track performance"><Banners /></Page>
}
