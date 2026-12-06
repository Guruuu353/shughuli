import React, { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { useApi } from '../api/hooks'
import { useAuth, useConfig } from '../auth/AuthProvider'
import { usePartner } from './ctx'
import { errMsg, store, useToast, money, when } from './lib'
import { Empty, ErrorBox, Loading, Progress } from './ui'
import { PayExplainer, SecPayment, validatePayment, validateVehicles } from './payments'
import { TYPES, completeness, emptyForm, fromProvider, isRiderType, toPayload, catsFor, SecBasics, SecDetails, SecDocs, SecHours, SecLocation, SecMedia, SecPayout, SecVehicle, StarterList, DOCS } from './forms'

export function Landing() {
  const { provider } = usePartner()
  const nav = useNavigate()
  if (provider && provider.status !== 'draft') return <StatusScreen />
  return (
    <div className="page pt-page">
      <div className="pt-hero">
        <h1 className="h1">Earn with Shughuli</h1>
        <p>Join Nakuru’s errands network. Pick how you want to work, tell us about your business and start receiving orders after a quick approval.</p>
      </div>
      <div className="pt-roles">
        {Object.entries(TYPES).map(([k, t]) => (
          <button key={k} className="card pt-role" onClick={() => nav('/partner/apply/' + k)}>
            <span className="pt-role-e">{t.emoji}</span>
            <div className="grow"><b>{t.label}</b><p className="muted small">{t.blurb}</p></div>
            <span className="green">›</span>
          </button>
        ))}
      </div>
      <p className="muted small center">Applications are reviewed within 1–2 working days. You can complete optional details later from your profile.</p>
      <Link className="linkbtn center" to="/">← Back to the customer app</Link>
    </div>
  )
}

export function StatusScreen() {
  const { provider: p, reload } = usePartner()
  const nav = useNavigate()
  const { user } = useAuth()
  const f = useMemo(() => fromProvider(p, user), [p, user])
  const c = completeness(f)
  const t = TYPES[p.type]
  const s = p.status
  return (
    <div className="page pt-page">
      <div className={'pt-status ' + s}>
        <div className="pt-status-i">{s === 'pending' ? '⏳' : s === 'rejected' ? '✖' : s === 'suspended' ? '⛔' : '✔'}</div>
        <h1 className="h1">{s === 'pending' ? 'Application under review' : s === 'rejected' ? 'Application not approved' : s === 'suspended' ? 'Account suspended' : 'Approved'}</h1>
        <p>{p.businessName} · {t.emoji} {t.label}</p>
        {s === 'pending' && <p className="small">Submitted {when(p.submittedAt)}. We will notify you here and by SMS once a decision is made — usually within 1–2 working days.</p>}
        {s === 'rejected' && <div className="pt-reason"><b>Reason</b><p>{p.rejectionReason || 'No reason was given. Please contact support.'}</p></div>}
        {s === 'suspended' && <p className="small">Please contact Shughuli support to resolve this.</p>}
      </div>
      {s === 'rejected' && <button className="btn lg full" onClick={() => nav('/partner/apply/' + p.type)}>Fix details and re-apply</button>}
      <div className="card stack">
        <div className="row between"><b>Profile completeness</b><b className="green">{c.pct}%</b></div>
        <Progress pct={c.pct} />
        {c.missing.length > 0 && <p className="small muted">Still to add: {c.missing.join(', ')}</p>}
        <Link className="btn ghost sm" style={{ alignSelf: "flex-start", marginTop: 4 }} to="/partner/profile">Edit my profile</Link>
      </div>
      <button className="linkbtn center" onClick={reload}>Refresh status</button>
      <Link className="linkbtn center" to="/">← Customer app</Link>
    </div>
  )
}

const stepsFor = (type) => (isRiderType(type)
  ? ['About you', type === 'mover' ? 'Vehicle & rates' : 'Vehicle', 'Documents', 'Payout', 'Review']
  : ['Basics', 'What you offer', 'Location', 'Hours', 'Price list', 'Payments', 'Documents & payout', 'Review'])

function validate(f, step, label, cfg) {
  const e = {}
  const rid = isRiderType(f.type)
  const phoneOk = (v) => /^(\+?254|0)?[17]\d{8}$/.test(String(v || '').replace(/\s/g, ''))
  if (label === 'Basics' || label === 'About you') {
    if (!f.businessName.trim() || f.businessName.trim().length < 2) e.businessName = 'Enter a name (at least 2 characters)'
    if (!phoneOk(f.phone)) e.phone = 'Enter a valid Kenyan phone number'
  }
  if (label === 'What you offer' && f.type === 'service' && !f.categories.length) e.categories = 'Pick the services you offer'
  if (label === 'What you offer' && f.type === 'shop' && !f.categories.length) e.categories = 'Pick at least one category'
  if (label === 'Location') {
    if (!f.areaId) e.areaId = 'Choose your area'
    if (!f.address.trim()) e.address = 'Enter your address'
    if (f.lat == null) e.lat = 'Pin your location on the map'
  }
  if (label.startsWith('Vehicle')) {
    Object.assign(e, validateVehicles(f.vehicles || [], f.type))
  }
  if (label === 'Payments') Object.assign(e, validatePayment(f.payment))
  if (label === 'Documents' || label === 'Documents & payout') {
    if (rid ? !f.documents.idNumber : !(f.documents.idNumber || f.documents.permitNo || f.docs.permit)) e['documents.idNumber'] = rid ? 'National ID number is required' : 'Provide an ID or business permit number'
    if (rid && !(f.docs.idFront && f.docs.selfie)) e.docs = 'Upload your ID (front) and a selfie'
  }
  if (label === 'Payout' || label === 'Documents & payout') {
    if (!phoneOk(f.payout.phone)) e['payout.phone'] = 'Enter a valid M-Pesa number'
  }
  return e
}

export function Wizard() {
  const { type } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const { user } = useAuth()
  const cfg = useConfig()
  const { provider, reload } = usePartner()
  const areas = useApi('/areas')
  const catsRes = useApi('/categories')
  const T = TYPES[type]
  const draftKey = 'partner.draft.' + type + '.' + user?.id
  const [f, setF] = useState(() => {
    if (provider && provider.type === type && ['rejected', 'draft'].includes(provider.status)) return fromProvider(provider, user)
    const d = store.get(draftKey, null); return d ? { ...emptyForm(type, user), ...d } : emptyForm(type, user)
  })
  const [step, setStep] = useState(0)
  const [err, setErr] = useState({})
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const steps = stepsFor(type)
  const label = steps[step]
  useEffect(() => { if (T) store.set(draftKey, f) }, [f]) // eslint-disable-line
  if (!T) return <div className="page"><Empty title="Unknown partner type" /><Link className="btn" to="/partner">Back</Link></div>
  if (provider && !['rejected', 'draft'].includes(provider.status)) return <StatusScreen />
  const set = (p) => setF((x) => ({ ...x, ...p }))
  const cats = catsFor(catsRes.data, type)
  const starterCats = type === 'laundry' ? ['laundry'] : f.categories
  const go = (d) => {
    if (d > 0) { const e = validate(f, step, label, cfg); setErr(e); if (Object.keys(e).length) { toast('Please fix the highlighted fields', 'err'); return } }
    setStep((s) => Math.max(0, Math.min(steps.length - 1, s + d))); window.scrollTo?.(0, 0)
  }
  const submit = async () => {
    const e = {}; steps.forEach((l, i) => Object.assign(e, validate(f, i, l, cfg)))
    if (Object.keys(e).length) { setErr(e); const bad = steps.findIndex((l) => Object.keys(validate(f, 0, l, cfg)).length); setStep(Math.max(0, bad)); return toast('Some required details are missing', 'err') }
    if (!agree) return toast('Please accept the agreement to apply', 'err')
    setBusy(true)
    try {
      const body = { type, ...toPayload(f, { apply: true }), acceptTerms: true }
      if (type === 'laundry' && !body.categories.length) body.categories = ['laundry']
      await api.post('/provider/apply', body)
      store.del(draftKey)
      let failed = 0
      if (f.starter.length && !isRiderType(type)) {
        for (const [i, r] of f.starter.entries()) { try { await api.post('/provider/items', { ...r, sort: i }) } catch { failed++ } }
        if (failed) toast(`${failed} price-list items could not be added - add them from Items later`, 'err')
      }
      toast('Application submitted!')
      await reload()
      nav('/partner', { replace: true })
    } catch (er) {
      if (er.fields) { setErr(er.fields); const keys = Object.keys(er.fields); const idx = steps.findIndex((l) => Object.keys(validate(f, 0, l, cfg)).length); setStep(idx >= 0 ? idx : keys.some((k) => k.startsWith('documents') || k === 'docs') ? steps.length - 2 : 0) }
      toast(errMsg(er), 'err')
    } finally { setBusy(false) }
  }
  const c = completeness(f)
  return (
    <div className="page pt-page pt-wiz">
      <button className="back" onClick={() => (step ? go(-1) : nav('/partner'))}>‹ {step ? 'Back' : 'Change type'}</button>
      <div className="row gap10"><span className="pt-role-e">{T.emoji}</span><div><h1 className="h1">Apply as {T.label.toLowerCase()}</h1><p className="muted small">Step {step + 1} of {steps.length}: {label}</p></div></div>
      <ol className="pt-steps">{steps.map((s, i) => <li key={s} className={i < step ? 'done' : i === step ? 'now' : ''}><span>{i < step ? '✓' : i + 1}</span><small>{s}</small></li>)}</ol>
      <div className="card stack pt-form">
        {(label === 'Basics' || label === 'About you') && <><SecBasics f={f} set={set} err={err} /><SecMedia f={f} set={set} /></>}
        {label === 'What you offer' && <SecDetails f={f} set={set} cats={cats} err={err} />}
        {label === 'Location' && <SecLocation f={f} set={set} areas={areas.data || []} err={err} />}
        {label === 'Hours' && <><SecHours f={f} set={set} /><small className="muted">You can switch Open/Closed any time from the console; these are your normal hours.</small></>}
        {label === 'Price list' && (
          <>
            <p className="small muted">Start with suggested items for your category. Edit prices now or later — you can add, rename and remove items any time from <b>Items</b>.</p>
            {starterCats.length ? <StarterList cats={starterCats} rows={f.starter} setRows={(starter) => set({ starter })} /> : <p className="muted">Pick your categories in the previous step to get suggestions, or skip and add items later.</p>}
          </>
        )}
        {label === 'Payments' && <SecPayment f={f} set={set} err={err} />}
        {label.startsWith('Vehicle') && <><SecVehicle f={f} set={set} cfg={cfg} err={err} /><SecDetails f={f} set={set} /></>}
        {label === 'Documents' && <SecDocs f={f} set={set} err={err} />}
        {label === 'Payout' && <><SecPayout f={f} set={set} err={err} /><PayExplainer rider /></>}
        {label === 'Documents & payout' && <><SecDocs f={f} set={set} err={err} /><hr /><SecPayout f={f} set={set} err={err} /></>}
        {label === 'Review' && (
          <>
            <h2 className="h2">Review your application</h2>
            <dl className="pt-dl">
              <dt>Name</dt><dd>{f.businessName}</dd><dt>Phone</dt><dd>{f.phone}</dd>
              {!isRiderType(type) && <><dt>Area</dt><dd>{(areas.data || []).find((a) => a.id === f.areaId)?.name || '-'} · {f.address}</dd><dt>Categories</dt><dd>{f.categories.join(', ') || '-'}</dd><dt>Price list</dt><dd>{f.starter.length} items</dd></>}
              {isRiderType(type) && <><dt>Vehicles</dt><dd>{(f.vehicles || []).map((v) => `${v.mode} ${v.plate || ''}`.trim()).join(' · ')}</dd></>}
              {!isRiderType(type) && <><dt>Goods payments</dt><dd>{f.payment.collectMode === 'self' ? 'Direct to my paybill/till' : 'Through Shughuli'}</dd></>}
              <dt>Payout</dt><dd>M-Pesa {f.payout.phone}</dd>
              <dt>Documents</dt><dd>{Object.values(f.docs).filter(Boolean).length} uploaded</dd>
            </dl>
            <div className="pt-meter"><div className="row between"><b>Profile completeness</b><b className="green">{c.pct}%</b></div><Progress pct={c.pct} />{c.missing.length > 0 && <small className="muted">Optional, add later: {c.missing.slice(0, 6).join(', ')}{c.missing.length > 6 ? '…' : ''}</small>}</div>
            <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>I have read and accept the <Link to={'/page/' + T.agreement} target="_blank" className="green">{isRiderType(type) ? 'Rider' : 'Provider'} Agreement</Link> and confirm my details are true.</span></label>
          </>
        )}
      </div>
      <div className="pt-actions">
        {step > 0 && <button className="btn ghost" onClick={() => go(-1)}>Back</button>}
        {label === 'Price list' && <button className="btn ghost" onClick={() => go(1)}>{f.starter.length ? 'Next' : 'Skip for now'}</button>}
        {label !== 'Review' && label !== 'Price list' && <button className="btn" onClick={() => go(1)}>Continue</button>}
        {label === 'Price list' && f.starter.length > 0 && null}
        {label === 'Review' && <button className="btn lg" disabled={busy || !agree} onClick={submit}>{busy ? 'Submitting…' : 'Submit application'}</button>}
      </div>
    </div>
  )
}
