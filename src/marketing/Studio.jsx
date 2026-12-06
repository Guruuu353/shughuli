import React, { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api/client'
import { FORMATS, PRESETS, T, defaults, qrDataUrl, renderSvg, svgToPngBlob, toDataUrl } from './assets'
import './studio.css'

const origin = () => (typeof window !== 'undefined' ? window.location.origin : '')
const digits = (v) => v.replace(/[^0-9+]/g, '')
const local = (p) => String(p || '').replace(/^\+?254(?=[17]\d{8}$)/, '0')

// Marketing Studio. mode='admin' builds app-level assets; mode='shop' builds assets for the signed-in provider.
export default function Studio({ mode }) {
  const [kit, setKit] = useState(null), [err, setErr] = useState(null)
  const [fmt, setFmt] = useState('poster')
  const [lang, setLang] = useState('en')
  const [f, setF] = useState(null)
  const [qr, setQr] = useState(null), [logo, setLogo] = useState(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const touched = useRef({})

  useEffect(() => {
    let off = false
    ;(async () => {
      try {
        if (mode === 'shop') {
          const k = await api.get('/marketing/shop-kit')
          if (off) return
          setKit({ name: k.provider.name, logoUrl: k.provider.logoUrl, items: k.topItems, url: origin() + k.link, phone: local(k.provider.phone) })
        } else {
          const c = await api.get('/config')
          if (off) return
          setKit({ name: c.app?.name || 'Shughuli', logoUrl: null, items: [], url: origin() + '/?ref=poster', phone: local(c.app?.whatsapp || c.app?.supportPhone) })
        }
      } catch (e) { if (!off) setErr(e.message || 'Could not load') }
    })()
    return () => { off = true }
  }, [mode])
  useEffect(() => { if (kit && !f) setF(defaults(mode, lang, kit)) }, [kit]) // eslint-disable-line
  // Language switch re-translates headline/subline unless the user typed their own.
  const setLanguage = (l) => { setLang(l); setF((x) => ({ ...x, lang: l, ...(touched.current.headline ? {} : { headline: defaults(mode, l).headline }), ...(touched.current.subline ? {} : { subline: defaults(mode, l).subline }) })) }
  const set = (k) => (v) => { touched.current[k] = true; setF((x) => ({ ...x, [k]: v })) }

  useEffect(() => { if (kit?.logoUrl) toDataUrl(kit.logoUrl).then(setLogo) }, [kit?.logoUrl])
  useEffect(() => { if (f) qrDataUrl(f.url, PRESETS[f.preset].qr).then(setQr).catch(() => setQr(null)) }, [f?.url, f?.preset]) // eslint-disable-line

  const svg = useMemo(() => (f && kit ? renderSvg(fmt, { ...f, name: kit.name, mode, items: kit.items, logo, qr }) : ''), [f, kit, fmt, logo, qr, mode])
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
        {mode === 'admin' && <div className="mk-seg" role="group" aria-label="Language"><button className={lang === 'en' ? 'on' : ''} onClick={() => setLanguage('en')}>English</button><button className={lang === 'sw' ? 'on' : ''} onClick={() => setLanguage('sw')}>Kiswahili</button></div>}
        {mode === 'shop' && <div className="mk-seg" role="group" aria-label="Language"><button className={lang === 'en' ? 'on' : ''} onClick={() => setLanguage('en')}>English</button><button className={lang === 'sw' ? 'on' : ''} onClick={() => setLanguage('sw')}>Kiswahili</button></div>}
        <label>Headline<input value={f.headline} maxLength={60} onChange={(e) => set('headline')(e.target.value)} /></label>
        <label>Short line<input value={f.subline} maxLength={110} onChange={(e) => set('subline')(e.target.value)} /></label>
        <label>Phone / WhatsApp<input type="tel" inputMode="tel" value={f.phone} placeholder="0712345678" onChange={(e) => set('phone')(digits(e.target.value))} /></label>
        <label>Link in the QR code<input type="url" inputMode="url" value={f.url} onChange={(e) => set('url')(e.target.value.trim())} /></label>
        <fieldset className="mk-colors"><legend>Colours</legend>{Object.entries(PRESETS).map(([k, p]) => (
          <button key={k} className={f.preset === k ? 'on' : ''} aria-label={p.label} title={p.label} aria-pressed={f.preset === k} onClick={() => setF((x) => ({ ...x, preset: k }))} style={{ background: `linear-gradient(135deg, ${p.bg} 55%, ${p.accent} 55%)` }} />))}</fieldset>
        <div className="mk-actions">
          <button className="mk-btn pri" disabled={busy || !qr} onClick={download}>⬇ Download PNG</button>
          <button className="mk-btn" onClick={print}>🖨 Print / PDF</button>
          <button className="mk-btn" onClick={share}>↗ Share</button>
          <a className="mk-btn" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}>WhatsApp</a>
          <button className="mk-btn" onClick={copy}>🔗 Copy link</button>
        </div>
        {msg && <div className="mk-msg" role="status">{msg}</div>}
        <p className="mk-hint">Print tip: choose “Save as PDF” or your printer, set margins to None and scale to 100%.</p>
      </div>
      <div className="mk-preview"><div className="mk-frame" style={{ aspectRatio: `${fm.w}/${fm.h}` }} data-testid="mk-preview" dangerouslySetInnerHTML={{ __html: svg.replace(/ width="\d+" height="\d+"/, ' width="100%" height="100%"') }} /></div>
      <div className="mk-print-sheet" aria-hidden dangerouslySetInnerHTML={{ __html: svg.replace(/ width="\d+" height="\d+"/, ' width="100%" height="100%"') }} />
    </div>
  )
}
