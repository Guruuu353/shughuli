import React, { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api/client'
import { useApi, useSocketEvent } from '../api/hooks'
import { getSocket } from '../api/socket'
import { MENUS } from './menus'
import { CATEGORIES } from './categories'
import { usePartner } from './ctx'
import { ago, errMsg, money, telLink, useInterval, useToast, waLink, when } from './lib'
import { Area, Chips, Empty, ErrorBox, Field, Loading, Sheet, Switch, TextIn, Upload } from './ui'
import { StarterList } from './forms'

/* =============================== ORDERS =============================== */
const STATUS_LABEL = { placed: 'New', accepted: 'Accepted', ready: 'Ready - finding rider', assigned: 'Rider assigned', picked_up: 'Picked up', on_the_way: 'On the way', delivered: 'Completed', cancelled: 'Cancelled', pending_payment: 'Awaiting payment' }
const isNew = (o) => o.status === 'placed' && o.providerStatus === 'pending'
const atLaundry = (o) => o.laundry?.stage === 'at_laundry' && o.status === 'delivered'
const bucket = (o) => (isNew(o) ? 'new' : ['accepted', 'ready', 'assigned', 'picked_up', 'on_the_way', 'placed'].includes(o.status) || atLaundry(o) ? 'active' : 'done')
const LAUNDRY_STAGE = { pickup: 'Awaiting collection from customer', at_laundry: 'Clothes at laundry', ready: 'Ready - return pending', awaiting_collection: 'Ready for customer collection', return: 'Return leg' }

export function OrdersPage() {
  const toast = useToast()
  const { data, loading, error, reload } = useApi('/provider/orders', { status: 'all', limit: 50 })
  const [tab, setTab] = useState('new')
  const [reject, setReject] = useState(null)
  const [complete, setComplete] = useState(null)
  const [busy, setBusy] = useState('')
  useSocketEvent('order:update', () => reload())
  useInterval(reload, 30000)
  const list = data || []
  const groups = useMemo(() => ({ new: list.filter((o) => bucket(o) === 'new'), active: list.filter((o) => bucket(o) === 'active'), done: list.filter((o) => bucket(o) === 'done') }), [list])
  useEffect(() => { if (data && tab === 'new' && !groups.new.length && groups.active.length) setTab('active') }, [!!data]) // eslint-disable-line
  const act = async (o, what, body) => {
    setBusy(o.id + what)
    try { await api.post(`/provider/orders/${o.id}/${what}`, body); toast(what === 'accept' ? 'Order accepted' : what === 'reject' ? 'Order rejected' : 'Updated'); reload() }
    catch (e) { toast(errMsg(e), 'err'); reload() } finally { setBusy('') }
  }
  return (
    <div className="page pt-page">
      <h1 className="h1">Orders</h1>
      <div className="seg full">{['new', 'active', 'done'].map((k) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{k === 'new' ? 'New' : k === 'active' ? 'In progress' : 'History'}{groups[k].length > 0 && k !== 'done' ? ` (${groups[k].length})` : ''}</button>)}</div>
      {loading && !data ? <Loading /> : error && !data ? <ErrorBox error={error} onRetry={reload} /> : !groups[tab].length ? (
        <Empty icon={tab === 'new' ? '🔔' : '📋'} title={tab === 'new' ? 'No new orders' : tab === 'active' ? 'Nothing in progress' : 'No past orders yet'} text={tab === 'new' ? 'Keep this screen open and switched to Open — new orders ring and vibrate.' : undefined} />
      ) : (
        <div className="pt-grid">{groups[tab].map((o) => <OrderCard key={o.id} o={o} busy={busy} act={act} onReject={() => setReject(o)} onComplete={() => setComplete(o)} />)}</div>
      )}
      {reject && <RejectSheet o={reject} onClose={() => setReject(null)} onGo={(reason) => { act(reject, 'reject', { reason }); setReject(null) }} />}
      {complete && <CompleteSheet o={complete} onClose={() => setComplete(null)} onDone={() => { setComplete(null); reload() }} />}
    </div>
  )
}

function OrderCard({ o, act, busy, onReject, onComplete }) {
  const svc = o.kind === 'service'
  const lines = o.lines || []
  const b = (w) => busy === o.id + w
  return (
    <div className={'card pt-order st-' + o.status}>
      <div className="row between"><b>#{o.id}</b><span className={'pt-pill ' + (isNew(o) ? 'amber' : o.status === 'cancelled' ? 'red' : o.status === 'delivered' ? 'grey' : 'green')}>{atLaundry(o) ? LAUNDRY_STAGE.at_laundry : STATUS_LABEL[o.status] || o.status}</span></div>
      <div className="muted small">{o.categoryName} · {ago(o.createdAt)}{o.rush ? ' · ⚡ Rush' : ''}{o.laundry?.speed === 'express' ? ' · Express' : ''}</div>
      {lines.length > 0 && <ul className="pt-lines">{lines.map((l, i) => <li key={i}><span>{l.qty} × {l.name}</span><b>{money(l.price * l.qty)}</b></li>)}</ul>}
      {o.notes && <p className="pt-note">📝 {o.notes}</p>}
      <div className="row between small"><span className="muted">{o.payMethod === 'cash' ? '💵 Cash' : o.payMethod === 'wallet' ? '👛 Wallet' : '📲 M-Pesa'} · {o.payStatus}</span><span>Items {money(o.itemsTotal)}</span></div>
      {o.earning > 0 && <div className="small">Your earning: <b className="green">{money(o.earning)}</b></div>}
      {o.laundry?.stage && o.leg === 'out' && <div className="small muted">Laundry: {LAUNDRY_STAGE[o.laundry.stage] || o.laundry.stage}</div>}
      {svc && o.dropoff && <div className="small">📍 {o.dropoff.name || o.dropoff.landmark || 'Customer location'}{o.dropoff.landmark ? ' · ' + o.dropoff.landmark : ''}</div>}
      {o.customer && <div className="row gap8 small"><span>👤 {o.customer.name}</span><a className="chip sm" href={telLink(o.customer.phone)}>📞 Call</a><a className="chip sm" href={waLink(o.customer.phone)} target="_blank" rel="noreferrer">WhatsApp</a></div>}
      {o.rider && <div className="row gap8 small"><span>🏍️ {o.rider.name}{o.rider.vehicle?.plate ? ' · ' + o.rider.vehicle.plate : ''}</span><a className="chip sm" href={telLink(o.rider.phone)}>📞</a></div>}
      <div className="pt-actions row">
        {isNew(o) && <><button className="btn red sm" onClick={onReject} disabled={!!busy}>Reject</button><button className="btn grow" disabled={!!busy} onClick={() => act(o, 'accept')}>{b('accept') ? '…' : 'Accept order'}</button></>}
        {!svc && o.status === 'accepted' && !o.laundry && <button className="btn grow" disabled={!!busy} onClick={() => act(o, 'ready')}>{b('ready') ? '…' : 'Mark ready for pickup'}</button>}
        {svc && o.status === 'accepted' && <button className="btn grow" disabled={!!busy} onClick={() => act(o, 'start')}>{b('start') ? '…' : 'Start job - on my way'}</button>}
        {svc && ['accepted', 'on_the_way'].includes(o.status) && o.status === 'on_the_way' && <button className="btn grow" onClick={onComplete}>Complete job (enter code)</button>}
        {atLaundry(o) && <button className="btn grow" disabled={!!busy} onClick={() => act(o, 'ready')}>{b('ready') ? '…' : 'Clothes done - mark ready'}</button>}
        {['ready', 'assigned'].includes(o.status) && <span className="muted small">{o.status === 'ready' ? 'Waiting for a rider to accept…' : 'Rider is coming to collect.'}</span>}
      </div>
    </div>
  )
}

function RejectSheet({ onClose, onGo }) {
  const [r, setR] = useState('')
  const opts = ['Out of stock', 'Too busy right now', 'Closing soon', 'Outside my service area', 'Cannot fulfil this request']
  return (
    <Sheet title="Reject this order?" onClose={onClose}>
      <p className="muted small">The customer is told why. Pick a reason.</p>
      <Chips single options={opts} value={r} onChange={setR} />
      <TextIn label="Or write your own" value={r} onChange={setR} maxLength={200} />
      <button className="btn red full" disabled={!r.trim()} onClick={() => onGo(r.trim())}>Reject order</button>
    </Sheet>
  )
}
function CompleteSheet({ o, onClose, onDone }) {
  const toast = useToast()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    let pos = {}
    try { const p = await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { timeout: 4000 })); pos = { lat: p.coords.latitude, lng: p.coords.longitude } } catch { /* optional */ }
    try { await api.post(`/provider/orders/${o.id}/complete`, { code: code.trim(), ...pos }); toast('Job completed'); onDone() } catch (e) { toast(errMsg(e), 'err') } finally { setBusy(false) }
  }
  return (
    <Sheet title={`Complete job #${o.id}`} onClose={onClose}>
      <p className="muted small">Ask the customer for their 4-digit handover code once the work is done to their satisfaction.</p>
      <TextIn label="Handover code" value={code} onChange={setCode} inputMode="numeric" maxLength={6} autoFocus />
      <button className="btn full" disabled={busy || !code.trim()} onClick={go}>{busy ? 'Checking…' : 'Confirm completion'}</button>
    </Sheet>
  )
}

/* =============================== ITEMS =============================== */
export function ItemsPage() {
  const toast = useToast()
  const { provider } = usePartner()
  const { data, loading, error, reload, setData } = useApi('/provider/items')
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState(null)
  const [bulk, setBulk] = useState(false)
  const items = (data || []).filter((i) => !q || (i.name + ' ' + (i.groupName || '')).toLowerCase().includes(q.toLowerCase()))
  const groups = useMemo(() => { const m = {}; items.forEach((i) => { (m[i.groupName || 'Other'] ||= []).push(i) }); return Object.entries(m) }, [data, q]) // eslint-disable-line
  const toggle = async (i) => {
    setData((l) => l.map((x) => (x.id === i.id ? { ...x, available: !x.available } : x)))
    try { await api.patch('/provider/items/' + i.id, { available: !i.available }) } catch (e) { toast(errMsg(e), 'err'); reload() }
  }
  const del = async (i) => {
    if (!confirm(`Delete “${i.name}”?`)) return
    try { await api.del('/provider/items/' + i.id); toast('Item deleted'); setEdit(null); reload() } catch (e) { toast(errMsg(e), 'err') }
  }
  return (
    <div className="page pt-page">
      <div className="row between"><h1 className="h1">Price list</h1><div className="row gap8"><button className="btn ghost sm" onClick={() => setBulk(true)}>＋ From template</button><button className="btn sm" onClick={() => setEdit({})}>＋ Add item</button></div></div>
      <input placeholder="Search items…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search items" />
      {loading && !data ? <Loading /> : error && !data ? <ErrorBox error={error} onRetry={reload} /> : !(data || []).length ? (
        <Empty icon="🏷️" title="No items yet" text="Customers order from this list. Add items one by one or start from our template for your category."><button className="btn" onClick={() => setBulk(true)}>Add from template</button></Empty>
      ) : groups.map(([g, rows]) => (
        <div key={g} className="menu-group"><div className="gh">{g} · {rows.length}</div>
          {rows.map((i) => (
            <div key={i.id} className={'item pt-item' + (i.available ? '' : ' off')}>
              {i.imageUrl ? <img src={i.imageUrl} alt="" className="pt-itemimg" /> : <div className="pt-itemimg ph">🏷️</div>}
              <button className="grow pt-linkrow" onClick={() => setEdit(i)}><b className="small">{i.name}{i.featured ? ' ⭐' : ''}</b><div className="muted small">{i.unit || ''}</div></button>
              <b className="small">{i.price == null ? 'ask' : money(i.price)}</b>
              <Switch on={i.available} onChange={() => toggle(i)} label={`${i.name} available`} />
            </div>
          ))}
        </div>
      ))}
      {edit && <ItemSheet item={edit} cats={provider.categories} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload() }} onDelete={del} />}
      {bulk && <BulkSheet existing={data || []} cats={provider.categories} onClose={() => setBulk(false)} onDone={() => { setBulk(false); reload() }} />}
    </div>
  )
}
function ItemSheet({ item, cats, onClose, onSaved, onDelete }) {
  const toast = useToast()
  const [f, setF] = useState({ name: '', groupName: '', unit: '', description: '', imageUrl: '', categoryId: cats?.[0] || '', available: true, featured: false, ...item, price: item.price ?? '' })
  const [busy, setBusy] = useState(false)
  const set = (p) => setF((x) => ({ ...x, ...p }))
  const save = async () => {
    if (!f.name.trim()) return toast('Enter an item name', 'err')
    setBusy(true)
    const body = { name: f.name.trim(), groupName: f.groupName || null, unit: f.unit || null, price: f.price === '' ? null : Number(f.price), description: f.description || null, imageUrl: f.imageUrl || null, categoryId: f.categoryId || null, available: f.available, featured: f.featured }
    try { item.id ? await api.patch('/provider/items/' + item.id, body) : await api.post('/provider/items', body); toast('Saved'); onSaved() } catch (e) { toast(errMsg(e), 'err') } finally { setBusy(false) }
  }
  return (
    <Sheet title={item.id ? 'Edit item' : 'Add item'} onClose={onClose}>
      <TextIn label="Name" req value={f.name} onChange={(v) => set({ name: v })} />
      <div className="pt-two"><TextIn label="Price (KES)" type="number" min="0" value={f.price} onChange={(v) => set({ price: v })} hint="Leave empty for “ask”" /><TextIn label="Unit" value={f.unit} onChange={(v) => set({ unit: v })} placeholder="each, per kg, 2kg…" /></div>
      <div className="pt-two"><TextIn label="Group / section" value={f.groupName} onChange={(v) => set({ groupName: v })} placeholder="e.g. Dry cleaning" />
        <Field label="Category"><select value={f.categoryId || ''} onChange={(e) => set({ categoryId: e.target.value })}><option value="">None</option>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field></div>
      <Area label="Description" rows={2} value={f.description} onChange={(v) => set({ description: v })} />
      <Upload label="Photo" value={f.imageUrl} onChange={(v) => set({ imageUrl: v })} />
      <label className="check"><input type="checkbox" checked={f.available} onChange={(e) => set({ available: e.target.checked })} /> Available</label>
      <label className="check"><input type="checkbox" checked={f.featured} onChange={(e) => set({ featured: e.target.checked })} /> Featured (shown first)</label>
      <div className="pt-actions row">{item.id && <button className="btn red sm" onClick={() => onDelete(item)}>Delete</button>}<button className="btn grow" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save item'}</button></div>
    </Sheet>
  )
}
function BulkSheet({ existing, cats, onClose, onDone }) {
  const toast = useToast()
  const avail = (cats || []).filter((c) => MENUS[c]?.length)
  const all = Object.keys(MENUS).filter((k) => MENUS[k].length)
  const options = avail.length ? avail : all
  const [rows, setRows] = useState([])
  const [prog, setProg] = useState(null)
  const [cat, setCat] = useState(options[0])
  const go = async () => {
    const names = new Set(existing.map((e) => e.name.toLowerCase()))
    const todo = rows.filter((r) => !names.has(r.name.toLowerCase()))
    let done = 0, fail = 0
    setProg(`0/${todo.length}`)
    try {
      for (let i = 0; i < todo.length; i += 50) {
        const chunk = todo.slice(i, i + 50).map((r) => ({ name: r.name, price: r.price ?? null, unit: r.unit || null, groupName: r.groupName || r.group || null, categoryId: r.categoryId || null }))
        await api.post('/provider/items-bulk', { items: chunk }); done += chunk.length; setProg(`${done}/${todo.length}`)
      }
    } catch { fail = todo.length - done }
    toast(`${done} items added${rows.length - todo.length ? `, ${rows.length - todo.length} skipped (already listed)` : ''}${fail ? `, ${fail} failed` : ''}`, fail ? 'err' : 'ok'); onDone()
  }
  return (
    <Sheet title="Add from template" onClose={onClose} wide>
      <p className="muted small">Tick the items you sell and set your own prices. Items you already have are skipped.</p>
      {options.length > 1 && <Field label="Template"><select value={cat} onChange={(e) => setCat(e.target.value)}>{(avail.length ? options : all).map((c) => <option key={c} value={c}>{CATEGORIES.find((x) => x.id === c)?.name || c}</option>)}</select></Field>}
      <StarterList key={cat} cats={[cat]} rows={rows} setRows={setRows} />
      <button className="btn full" disabled={!rows.length || !!prog} onClick={go}>{prog ? `Adding ${prog}…` : `Add ${rows.length} items`}</button>
    </Sheet>
  )
}

/* =============================== POSTS =============================== */
const POST_TYPES = [['offer', '🏷️ Offer'], ['tip', '💡 Tip'], ['video', '🎬 Video'], ['update', '📣 Update']]
export function PostsPage() {
  const toast = useToast()
  const { provider } = usePartner()
  const [mine, setMine] = useState(null)
  const [err, setErr] = useState(null)
  const [make, setMake] = useState(false)
  const load = async () => {
    try {
      setMine(await api.get('/provider/posts')); setErr(null)
    } catch (e) { setErr(e) }
  }
  useEffect(() => { load() }, []) // eslint-disable-line
  const del = async (p) => { if (!confirm('Delete this post?')) return; try { await api.del('/posts/' + p.id); toast('Post deleted'); load() } catch (e) { toast(errMsg(e), 'err') } }
  return (
    <div className="page pt-page">
      <div className="row between"><h1 className="h1">Posts</h1><button className="btn sm" onClick={() => setMake(true)}>＋ New post</button></div>
      <p className="muted small">Offers, tips and short videos appear in the Shughuli feed and on your page.</p>
      {err ? <ErrorBox error={err} onRetry={load} /> : !mine ? <Loading /> : !mine.length ? <Empty icon="📣" title="No posts yet" text="Share an offer or a quick tip to attract customers."><button className="btn" onClick={() => setMake(true)}>Create a post</button></Empty> : (
        <div className="pt-grid">{mine.map((p) => (
          <div key={p.id} className="card stack">
            <div className="row between"><span className="pt-pill cap green">{p.type}</span><span className="muted small">{ago(p.createdAt)}</span></div>
            {p.mediaUrl && (p.type === 'video' ? <video src={p.mediaUrl} controls className="pt-media" poster={p.posterUrl || undefined} /> : <img src={p.mediaUrl} alt="" className="pt-media" />)}
            {p.text && <p>{p.text}</p>}
            {p.offerPrice != null && <b className="green">{money(p.offerPrice)}</b>}
            <div className="row between small muted"><span>♥ {p.likesCount} · 💬 {p.commentsCount} · 👁 {p.viewsCount}</span><button className="linkbtn" style={{ color: 'var(--red)' }} onClick={() => del(p)}>Delete</button></div>
          </div>))}</div>
      )}
      {make && <PostSheet onClose={() => setMake(false)} onDone={() => { setMake(false); load() }} />}
    </div>
  )
}
function PostSheet({ onClose, onDone }) {
  const toast = useToast()
  const items = useApi('/provider/items')
  const [f, setF] = useState({ type: 'offer', text: '', mediaUrl: '', posterUrl: '', offerPrice: '', itemId: '', expiresAt: '' })
  const [busy, setBusy] = useState(false)
  const set = (p) => setF((x) => ({ ...x, ...p }))
  const save = async () => {
    setBusy(true)
    const body = { type: f.type, text: f.text, mediaUrl: f.mediaUrl || null, posterUrl: f.posterUrl || null, itemId: f.itemId || null, offerPrice: f.type === 'offer' && f.offerPrice !== '' ? Number(f.offerPrice) : null, expiresAt: f.expiresAt ? new Date(f.expiresAt + 'T23:59:00').toISOString() : null }
    try { await api.post('/posts', body); toast('Posted!'); onDone() } catch (e) { toast(errMsg(e), 'err') } finally { setBusy(false) }
  }
  return (
    <Sheet title="New post" onClose={onClose}>
      <Chips single options={POST_TYPES.map(([id, label]) => ({ id, label }))} value={f.type} onChange={(v) => set({ type: v })} />
      <Area label="Text" rows={3} value={f.text} onChange={(v) => set({ text: v })} maxLength={2000} placeholder={f.type === 'offer' ? 'e.g. 20% off all duvets this weekend' : 'Say something helpful…'} />
      <Upload kind={f.type === 'video' ? 'video' : 'image'} label={f.type === 'video' ? 'Video (required)' : 'Photo (optional)'} value={f.mediaUrl} onChange={(v) => set({ mediaUrl: v })} />
      {f.type === 'video' && <Upload label="Cover image (optional)" value={f.posterUrl} onChange={(v) => set({ posterUrl: v })} />}
      {f.type === 'offer' && <div className="pt-two"><TextIn label="Offer price (KES)" req type="number" min="0" value={f.offerPrice} onChange={(v) => set({ offerPrice: v })} />
        <Field label="Linked item"><select value={f.itemId} onChange={(e) => set({ itemId: e.target.value })}><option value="">None</option>{(items.data || []).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></Field></div>}
      <TextIn label="Expires (optional)" type="date" value={f.expiresAt} onChange={(v) => set({ expiresAt: v })} />
      <button className="btn full" disabled={busy || (!f.text && !f.mediaUrl) || (f.type === 'video' && !f.mediaUrl) || (f.type === 'offer' && f.offerPrice === '')} onClick={save}>{busy ? 'Posting…' : 'Publish'}</button>
    </Sheet>
  )
}

/* =============================== GO LIVE =============================== */
const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }
export function LivePage() {
  const toast = useToast()
  const { provider } = usePartner()
  const [title, setTitle] = useState('')
  const [transport, setTransport] = useState('webrtc')
  const [embed, setEmbed] = useState('')
  const [session, setSession] = useState(null)
  const [existing, setExisting] = useState(null)
  const [viewers, setViewers] = useState(0)
  const [msgs, setMsgs] = useState([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [cam, setCam] = useState('user')
  const video = useRef(), stream = useRef(), pcs = useRef(new Map()), sid = useRef(null)
  const flagOk = true

  useEffect(() => { api.get('/live').then((r) => setExisting((r.items || []).find((s) => s.provider?.id === provider.id) || null)).catch(() => {}) }, [provider.id])
  useEffect(() => () => { stopAll() }, []) // eslint-disable-line
  function stopAll() {
    stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null
    pcs.current.forEach((pc) => pc.close()); pcs.current.clear()
    if (sid.current) { getSocket().emit('live:leave', { id: sid.current }) }
  }
  const getMedia = async (facing = cam) => {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot access the camera')
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: true })
    stream.current = s
    return s
  }
  useEffect(() => { if (session && session.transport === 'webrtc' && video.current && stream.current) video.current.srcObject = stream.current }, [session])

  const join = (id) => new Promise((res, rej) => getSocket().emit('live:join', { id }, (a) => (a?.ok ? res(a) : rej(new Error(a?.error === 'not_live' ? 'Session is not live' : 'Could not join the live room')))))
  const begin = async (resume) => {
    setBusy(true)
    try {
      let s = resume
      if (transport === 'webrtc' || resume?.transport === 'webrtc') await getMedia()
      if (!s) s = await api.post('/live/start', { title: title.trim(), transport, embedUrl: transport === 'embed' ? embed.trim() : null })
      sid.current = s.id
      const a = await join(s.id)
      setViewers(a.viewers || 0); setMsgs((s.messages || []).slice(-30)); setSession(s); setExisting(null)
      toast(resume ? 'Resumed your live session' : 'You are live!')
    } catch (e) { stream.current?.getTracks().forEach((t) => t.stop()); toast(e.name === 'NotAllowedError' ? 'Camera/microphone permission denied' : e.name === 'NotFoundError' ? 'No camera found' : errMsg(e), 'err') } finally { setBusy(false) }
  }
  const resume = async () => { const r = await api.get('/live/' + existing.id); await begin({ ...existing, ...r }) }
  const end = async (id = session?.id) => {
    try { await api.post(`/live/${id}/end`) } catch (e) { toast(errMsg(e), 'err') }
    stopAll(); sid.current = null; setSession(null); setExisting(null); setViewers(0); toast('Live session ended')
  }
  const makePeer = async (viewerId) => {
    if (!stream.current) return
    const pc = new RTCPeerConnection(ICE)
    pcs.current.set(viewerId, pc)
    stream.current.getTracks().forEach((t) => pc.addTrack(t, stream.current))
    pc.onicecandidate = (e) => e.candidate && getSocket().emit('live:ice', { id: sid.current, to: viewerId, candidate: e.candidate })
    pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) pcs.current.delete(viewerId) }
    const offer = await pc.createOffer(); await pc.setLocalDescription(offer)
    getSocket().emit('live:offer', { id: sid.current, to: viewerId, sdp: pc.localDescription })
  }
  useSocketEvent('live:viewer-joined', (p) => { if (p.id === sid.current) makePeer(p.viewerId).catch(() => {}) })
  useSocketEvent('live:answer', (p) => { const pc = pcs.current.get(p.from); if (pc && p.id === sid.current) pc.setRemoteDescription(p.sdp).catch(() => {}) })
  useSocketEvent('live:ice', (p) => { const pc = pcs.current.get(p.from); if (pc && p.id === sid.current && p.candidate) pc.addIceCandidate(p.candidate).catch(() => {}) })
  useSocketEvent('live:viewers', (p) => { if (p.id === sid.current) setViewers(p.count) })
  useSocketEvent('live:message', (m) => setMsgs((l) => (l.some((x) => x.id === m.id) ? l : [...l, m].slice(-80))))
  useSocketEvent('live:ended', (p) => { if (p.id === sid.current) { stopAll(); sid.current = null; setSession(null) } })
  const send = () => { if (!text.trim()) return; getSocket().emit('live:chat', { id: session.id, text: text.trim() }, (a) => a?.error && toast('Message not sent', 'err')); setText('') }
  const flip = async () => {
    const next = cam === 'user' ? 'environment' : 'user'
    try {
      const old = stream.current; const s = await getMedia(next); setCam(next); old?.getTracks().forEach((t) => t.stop()); video.current.srcObject = s
      const vt = s.getVideoTracks()[0]; pcs.current.forEach((pc) => pc.getSenders().find((x) => x.track?.kind === 'video')?.replaceTrack(vt))
    } catch (e) { toast('Could not switch camera', 'err') }
  }
  const chatEnd = useRef(); useEffect(() => { chatEnd.current?.scrollIntoView?.({ block: 'nearest' }) }, [msgs.length])

  if (session) return (
    <div className="page pt-page">
      <div className="row between"><h1 className="h1"><span className="live-tag">● LIVE</span> {session.title}</h1><button className="btn red sm" onClick={() => end()}>End stream</button></div>
      <div className="pt-live">
        <div className="stack">
          {session.transport === 'webrtc' ? <video ref={video} autoPlay muted playsInline className="cam" aria-label="Camera preview" /> : <div className="card"><b>Streaming via external link</b><p className="small muted break">{session.embedUrl}</p></div>}
          <div className="row gap10 between"><span className="pt-pill green">👁 {viewers} watching</span>{session.transport === 'webrtc' && <button className="btn ghost sm" onClick={flip}>🔄 Flip camera</button>}</div>
        </div>
        <div className="card pt-chat">
          <b>Live chat</b>
          <div className="pt-chat-l">{msgs.length ? msgs.map((m) => <div key={m.id} className="small"><b>{m.name}:</b> {m.text}</div>) : <span className="muted small">No messages yet.</span>}<div ref={chatEnd} /></div>
          <div className="row gap8"><input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} placeholder="Say something…" aria-label="Chat message" /><button className="btn sm" onClick={send}>Send</button></div>
        </div>
      </div>
    </div>
  )
  return (
    <div className="page pt-page">
      <h1 className="h1">Go live</h1>
      <p className="muted small">Stream your shop or work to customers in the Shughuli feed. Your followers get notified.</p>
      {existing && <div className="card note"><b>You have a live session in progress</b><p className="small">“{existing.title}” is still marked live.</p><div className="row gap8"><button className="btn sm" onClick={resume} disabled={busy}>Resume streaming</button><button className="btn red sm" onClick={() => end(existing.id)}>End it</button></div></div>}
      <div className="card stack">
        <TextIn label="Title" req value={title} onChange={setTitle} placeholder="e.g. Fresh vegetables just arrived!" maxLength={120} />
        <div className="seg full"><button className={transport === 'webrtc' ? 'on' : ''} onClick={() => setTransport('webrtc')}>📷 Use my camera</button><button className={transport === 'embed' ? 'on' : ''} onClick={() => setTransport('embed')}>🔗 External link</button></div>
        {transport === 'embed' && <TextIn label="Embed / stream URL" value={embed} onChange={setEmbed} placeholder="https://www.youtube.com/embed/…" hint="Paste an embeddable YouTube/Facebook live URL" />}
        {transport === 'webrtc' && <small className="muted">Your browser will ask for camera and microphone access. Keep this screen open while streaming.</small>}
        <button className="btn lg full" disabled={busy || title.trim().length < 2 || (transport === 'embed' && !/^https?:\/\//.test(embed)) || !flagOk} onClick={() => begin()}>{busy ? 'Starting…' : '● Start live'}</button>
      </div>
    </div>
  )
}
