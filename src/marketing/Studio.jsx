import React, { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api/client'
import { FORMATS, PRESETS, STYLES, defaults, ideasFor, qrDataUrl, renderSvg, svgToPngBlob, toDataUrl } from './assets'
import { uploadImage } from './media'
import './studio.css'

const origin = () => (typeof window !== 'undefined' ? window.location.origin : '')
const digits = (v) => v.replace(/[^0-9+]/g, '')
const local = (p) => String(p || '').replace(/^\+?254(?=[17]\d{8}$)/, '0')

// Marketing Studio. mode='admin' builds app-level assets; mode='shop' builds assets for the signed-in provider.
export default function Studio({ mode, onPromote }) {
  const [kit, setKit] = useState(null), [err, setErr] = useState(null)
  const [fmt, setFmt] = useState('poster')
  const [lang, setLang] = useState('en')
  const [f, setF] = useState(null)
  const [qr, setQr] = useState(null), [logo, setLogo] = useState(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const touched = useRef({})
  const [biz, setBiz] = useState(''), [bizList, setBizList] = useState([])   // admin: design for a particular business
  const [picked, setPicked] = useState([]), [extra, setExtra] = useState([]) // product ids, and photos added from the device
  const [imgs, setImgs] = useState({})
  const [offer, setOffer] = useState(''), [until, setUntil] = useState('')
  const [place, setPlace] = useState('home_hero'), [days, setDays] = useState(7)
  const shopMode = mode === 'shop' || !!biz
  useEffect(() => { if (mode === 'admin') api.get('/admin/providers', { status: 'approved', limit: 500 }).then((r) => setBizList(r.items.filter((p) => !['rider', 'mover'].includes(p.type)))).catch(() => {}) }, [mode])

  useEffect(() => {
    let off = false
    ;(async () => {
      try {
        let next
        if (mode === 'shop' || biz) {
          const k = await api.get(biz ? `/admin/studio-kit/${biz}` : '/marketing/shop-kit')
          next = { name: k.provider.name, logoUrl: k.provider.logoUrl, items: k.topItems, categories: k.provider.categories, providerId: k.provider.id, url: origin() + k.link, path: k.link, phone: local(k.provider.phone) }
        } else {
          const c = await api.get('/config')
          next = { name: c.app?.name || 'Shughuli', logoUrl: null, items: [], categories: [], url: origin() + '/?ref=poster', phone: local(c.app?.whatsapp || c.app?.supportPhone) }
        }
        if (off) return
        setKit(next); setLogo(null); setPicked(next.items.slice(0, 4).map((i) => i.id)); touched.current = {}
        setF((x) => ({ ...defaults(biz ? 'shop' : mode, x?.lang || 'en', next), preset: x?.preset || 'green', style: x?.style || 'classic' }))
      } catch (e) { if (!off) setErr(e.message || 'Could not load') }
    })()
    return () => { off = true }
  }, [mode, biz])
  // Language switch re-translates headline/subline unless the user typed their own.
  const setLanguage = (l) => { setLang(l); setF((x) => ({ ...x, lang: l, ...(touched.current.headline ? {} : { headline: defaults(shopMode ? 'shop' : mode, l).headline }), ...(touched.current.subline ? {} : { subline: defaults(shopMode ? 'shop' : mode, l).subline }) })) }
  const set = (k) => (v) => { touched.current[k] = true; setF((x) => ({ ...x, [k]: v })) }

  useEffect(() => { if (kit?.logoUrl) toDataUrl(kit.logoUrl).then(setLogo) }, [kit?.logoUrl])
  useEffect(() => { if (f) qrDataUrl(f.url, PRESETS[f.preset].qr).then(setQr).catch(() => setQr(null)) }, [f?.url, f?.preset]) // eslint-disable-line

  // Photos are turned into data URLs once, so they survive the SVG to PNG step.
  useEffect(() => {
    (kit?.items || []).filter((i) => picked.includes(i.id) && i.imageUrl && !(i.id in imgs)).forEach((i) => toDataUrl(i.imageUrl).then((d) => setImgs((m) => ({ ...m, [i.id]: d }))))
  }, [picked, kit]) // eslint-disable-line
  const items = useMemo(() => [...extra, ...(kit?.items || []).filter((i) => picked.includes(i.id)).map((i) => ({ ...i, img: imgs[i.id] }))].slice(0, 9), [kit, picked, extra, imgs])
  const svg = useMemo(() => (f && kit ? renderSvg(fmt, { ...f, name: kit.name, mode: shopMode ? 'shop' : 'admin', items, logo, qr, offer: offer.trim(), until: until ? new Date(until).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' }) : '' }) : ''), [f, kit, fmt, logo, qr, shopMode, items, offer, until])
  // a small live preview of each style with the person's own content
  const thumbs = useMemo(() => (f && kit ? Object.keys(STYLES).map((k) => [k, 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(renderSvg(fmt, { ...f, style: k, name: kit.name, mode: shopMode ? 'shop' : 'admin', items, logo, qr, offer: offer.trim() }))]) : []), [f, kit, fmt, logo, qr, shopMode, items, offer])
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length + extra.length >= 9 ? p : [...p, id]))
  const addPhotos = (e) => {
    const files = [...(e.target.files || [])]; e.target.value = ''
    files.slice(0, 9 - extra.length).forEach((file) => {
      if (!file.type.startsWith('image/')) return flash('Only photos can be added')
      const url = URL.createObjectURL(file), img = new Image()
      img.onload = () => {
        const k = Math.min(1, 900 / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = img.width * k; cv.height = img.height * k
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url)
        setExtra((x) => [...x, { id: 'x' + Date.now() + Math.random(), name: file.name.replace(/\.\w+$/, '').replace(/[-_]/g, ' ').slice(0, 30), price: '', img: cv.toDataURL('image/jpeg', 0.85) }].slice(0, 9))
      }
      img.onerror = () => { URL.revokeObjectURL(url); flash('That photo could not be read') }
      img.src = url
    })
  }
  const editExtra = (id, patch) => setExtra((x) => x.map((i) => (i.id === id ? { ...i, ...patch } : i)))
  const fm = FORMATS[fmt]
  const flash = (m) => { setMsg(m); setTimeout(() => setMsg(''), 4000) }
  const fileName = `${(kit?.name || 'shughuli').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${fmt}.png`
  const png = (scale = 1) => svgToPngBlob(svg, fm.w, fm.h, scale)

  const download = async () => {
    setBusy(true)
    try { const b = await png(1); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = fileName; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); flash('Downloaded ' + fileName) }
    catch (e) { flash(e.message) } finally { setBusy(false) }
  }
  const print = () => {
    let st = document.getElementById('mk-page-style')
    if (!st) { st = document.createElement('style'); st.id = 'mk-page-style'; document.head.appendChild(st) }
    const [w, h] = fm.mm || [fm.w * 0.2646, fm.h * 0.2646]
    st.textContent = `@media print { @page { size: ${w}mm ${h}mm; margin: 0 } }`
    document.body.classList.add('mk-printing'); setTimeout(() => { window.print(); setTimeout(() => document.body.classList.remove('mk-printing'), 500) }, 50)
  }
  const uploadDesign = async (which) => {
    const m = FORMATS[which]
    const own = renderSvg(which, { ...f, name: kit.name, mode: shopMode ? 'shop' : 'admin', items, logo, qr, offer: offer.trim(), until: '' })
    const b = await svgToPngBlob(own, m.w, m.h, 1)
    return (await uploadImage(new File([b], `design-${which}.png`, { type: 'image/png' }))).url
  }
  const publish = async (fn) => { setBusy(true); try { await fn() } catch (e) { flash(e.message || 'Could not publish') } finally { setBusy(false) } }
  const postToFeed = () => publish(async () => {
    const mediaUrl = await uploadDesign('social')
    await api.post('/posts', { type: 'update', text: [f.headline, offer.trim(), f.subline].filter(Boolean).join('. ').slice(0, 500), mediaUrl })
    flash('Posted. It is now on the feed.')
  })
  const promote = () => publish(async () => onPromote({ imageUrl: (await uploadDesign('banner')) + '#design', title: f.headline.slice(0, 80) }))
  const publishBanner = () => publish(async () => {
    if (f.headline.trim().length < 2) throw new Error('Write a headline first')
    const imageUrl = (await uploadDesign('banner')) + '#design'
    await api.post('/admin/promos', { title: f.headline.trim(), subtitle: f.subline || null, imageUrl, ctaLabel: 'Order now', linkUrl: kit.path || '/', placement: place, days: Math.min(90, Math.max(1, Number(days) || 1)), providerId: kit.providerId || null })
    flash('Published. The banner is live in the app.')
  })
  const shareText = `${f?.headline || ''} ${f?.url || ''}`.trim()
  const share = async () => {
    try {
      const b = await png(1), file = new File([b], fileName, { type: 'image/png' })
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text: shareText, title: kit.name })
      else if (navigator.share) await navigator.share({ text: shareText, url: f.url, title: kit.name })
      else flash('Sharing is not supported here: use Download or the WhatsApp button.')
    } catch (e) { if (e.name !== 'AbortError') flash('Could not share: ' + e.message) }
  }
  const copy = async () => { try { await navigator.clipboard.writeText(f.url); flash('Link copied') } catch { flash('Copy failed: ' + f.url) } }

  if (err) return <div className="mk-err" role="alert">{err}</div>
  if (!f) return <p>Loading…</p>
  return (
    <div className="mk">
      <div className="mk-controls">
        <label>Design<select value={fmt} onChange={(e) => setFmt(e.target.value)} aria-label="Asset type">{Object.entries(FORMATS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
        {mode === 'admin' && <label>Design for<select value={biz} onChange={(e) => { setBiz(e.target.value); setExtra([]) }} aria-label="Business"><option value="">Shughuli (the app)</option>{bizList.map((p) => <option key={p.id} value={p.id}>{p.businessName}</option>)}</select></label>}
        {mode === 'admin' && <div className="mk-seg" role="group" aria-label="Language"><button className={lang === 'en' ? 'on' : ''} onClick={() => setLanguage('en')}>English</button><button className={lang === 'sw' ? 'on' : ''} onClick={() => setLanguage('sw')}>Kiswahili</button></div>}
        {mode === 'shop' && <div className="mk-seg" role="group" aria-label="Language"><button className={lang === 'en' ? 'on' : ''} onClick={() => setLanguage('en')}>English</button><button className={lang === 'sw' ? 'on' : ''} onClick={() => setLanguage('sw')}>Kiswahili</button></div>}
        <label>Headline<input value={f.headline} maxLength={60} onChange={(e) => set('headline')(e.target.value)} /></label>
        {shopMode && <div className="mk-ideas" role="group" aria-label="Headline ideas">{ideasFor(kit.categories).map((h) => <button key={h} type="button" onClick={() => set('headline')(h)}>{h}</button>)}</div>}
        <label>Short line<input value={f.subline} maxLength={110} onChange={(e) => set('subline')(e.target.value)} /></label>
        <div className="mk-two"><label>Offer badge (optional)<input value={offer} maxLength={22} placeholder="e.g. 10% off today" onChange={(e) => setOffer(e.target.value)} /></label>
          <label>Valid until<input type="date" min={new Date().toISOString().slice(0, 10)} value={until} onChange={(e) => setUntil(e.target.value)} /></label></div>
        {shopMode && kit.items.length > 0 && <div className="mk-block"><b>Products to show <small>({items.length}/9)</small></b>
          <div className="mk-picks">{kit.items.map((i) => <button type="button" key={i.id} aria-pressed={picked.includes(i.id)} className={picked.includes(i.id) ? 'on' : ''} onClick={() => toggle(i.id)}>
            {i.imageUrl ? <img src={i.imageUrl} alt="" loading="lazy" /> : <span aria-hidden>{i.name[0]}</span>}<em>{i.name}</em>{i.price != null && <small>KES {i.price}</small>}</button>)}</div></div>}
        <div className="mk-block"><b>Your own photos</b>
          <input type="file" accept="image/*" multiple aria-label="Add photos" onChange={addPhotos} />
          {extra.map((i) => <div className="mk-extra" key={i.id}><img src={i.img} alt="" /><input value={i.name} maxLength={30} aria-label="Photo caption" onChange={(e) => editExtra(i.id, { name: e.target.value })} /><input inputMode="numeric" placeholder="Price" aria-label="Photo price" value={i.price} onChange={(e) => editExtra(i.id, { price: e.target.value.replace(/\D/g, '').slice(0, 7) })} /><button type="button" aria-label="Remove photo" onClick={() => setExtra((x) => x.filter((y) => y.id !== i.id))}>✕</button></div>)}</div>
        <label>Phone / WhatsApp<input type="tel" inputMode="tel" value={f.phone} placeholder="0712345678" onChange={(e) => set('phone')(digits(e.target.value))} /></label>
        <label>Link in the QR code<input type="url" inputMode="url" value={f.url} onChange={(e) => set('url')(e.target.value.trim())} /></label>
        <div className="mk-block"><b>Style</b><div className="mk-styles">{thumbs.map(([k, src]) => (
          <button type="button" key={k} className={(f.style || 'classic') === k ? 'on' : ''} aria-pressed={(f.style || 'classic') === k} onClick={() => setF((x) => ({ ...x, style: k }))}><img src={src} alt="" /><span>{STYLES[k].label}</span></button>))}</div>
          {f.style === 'photo' && !items.some((i) => i.img) && <p className="mk-hint">Add a photo, or pick a product that has one, to fill the background.</p>}</div>
        <fieldset className="mk-colors"><legend>Colours</legend>{Object.entries(PRESETS).map(([k, p]) => (
          <button key={k} className={f.preset === k ? 'on' : ''} aria-label={p.label} title={p.label} aria-pressed={f.preset === k} onClick={() => setF((x) => ({ ...x, preset: k }))} style={{ background: `linear-gradient(135deg, ${p.bg} 55%, ${p.accent} 55%)` }} />))}</fieldset>
        <div className="mk-actions">
          <button className="mk-btn pri" disabled={busy || !qr} onClick={download}>⬇ Download PNG</button>
          <button className="mk-btn" onClick={print}>🖨 Print / PDF</button>
          <button className="mk-btn" onClick={share}>↗ Share</button>
          <a className="mk-btn" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}>WhatsApp</a>
          <button className="mk-btn" onClick={copy}>🔗 Copy link</button>
        </div>
        {mode === 'shop' && <div className="mk-block"><b>Sell with it</b><div className="mk-actions">
          <button className="mk-btn pri" disabled={busy || !qr} onClick={postToFeed}>📣 Post to the feed (free)</button>
          {onPromote && <button className="mk-btn" disabled={busy || !qr} onClick={promote}>⭐ Run as a banner</button>}</div></div>}
        {mode === 'admin' && <div className="mk-block"><b>Publish in the app</b><div className="mk-two">
          <label>Where<select value={place} onChange={(e) => setPlace(e.target.value)} aria-label="Banner placement"><option value="home_hero">Home top banner</option><option value="home_mid">Home middle strip</option><option value="explore">Explore page</option><option value="feed">Feed</option></select></label>
          <label>Days<input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, '').slice(0, 2))} aria-label="Banner days" /></label></div>
          <button className="mk-btn pri" disabled={busy || !qr} onClick={publishBanner}>📣 Publish banner now</button></div>}
        {msg && <div className="mk-msg" role="status">{msg}</div>}
        <p className="mk-hint">Print tip: choose “Save as PDF” or your printer, set margins to None and scale to 100%.</p>
      </div>
      <div className="mk-preview"><div className="mk-frame" style={{ aspectRatio: `${fm.w}/${fm.h}` }} data-testid="mk-preview" dangerouslySetInnerHTML={{ __html: svg.replace(/ width="\d+" height="\d+"/, ' width="100%" height="100%"') }} /></div>
      <div className="mk-print-sheet" aria-hidden dangerouslySetInnerHTML={{ __html: svg.replace(/ width="\d+" height="\d+"/, ' width="100%" height="100%"') }} />
    </div>
  )
}
