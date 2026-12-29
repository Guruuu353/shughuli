import React, { useEffect, useMemo, useState } from 'react'
import { api } from '../../api/client'
import { useApi } from '../../api/hooks'
import { Badge, Card, ErrorBox, Field, KV, Loading, Page, Switch, Tabs, errText, human, useConfirm, useToast } from '../ui'
import { useSearchParams } from 'react-router-dom'
import PaymentsTab from './settings/PaymentsTab'

// Field metadata: label, hint, unit and client-side bounds (mirrors the server zod schema; the server remains the authority).
const pct = { min: 0, max: 100, unit: '%' }
const TEL = { type: 'tel', tel: true, pattern: /^(\+?\d{9,15})?$/, patternMsg: 'Digits only (optional leading +), 9-15 digits' }
const URLF = { type: 'url', pattern: /^$|^https?:\/\/[^\s.]+\.\S+$/, patternMsg: 'Enter a full link starting with https://', hint: 'https://…' }
const MONEY = { min: 0, max: 10000000, unit: 'KES' }
const M = {
  'app.name': { label: 'App name', req: true, max: 60 }, 'app.tagline': { label: 'Tagline' }, 'app.city': { label: 'Launch city' },
  'app.supportPhone': { label: 'Support phone', hint: 'Digits only, e.g. 0712345678 or +254712345678', ...TEL }, 'app.whatsapp': { label: 'Support WhatsApp', hint: 'Digits only, e.g. 0712345678', ...TEL }, 'app.email': { label: 'Support email', type: 'email', email: true },
  'app.company.name': { label: 'Company / brand name' }, 'app.company.legalName': { label: 'Company legal name', hint: 'As on your registration certificate' }, 'app.company.address': { label: 'Company address' }, 'app.company.kraPin': { label: 'KRA PIN', hint: 'Format A000000000A', upper: true, pattern: /^$|^[A-Z]\d{9}[A-Z]$/, patternMsg: 'KRA PIN looks like A000000000A (letter, 9 digits, letter)' },
  'app.supportHours': { label: 'Support hours', hint: 'e.g. Mon-Sat 8:00-18:00' }, 'app.smsSenderId': { label: 'SMS sender ID', hint: 'Up to 11 letters/digits, no spaces', pattern: /^[A-Za-z0-9]{0,11}$/, patternMsg: 'Up to 11 letters or digits, no spaces', max: 11 },
  'app.defaultLanguage': { label: 'Default language', options: [['en', 'English'], ['sw', 'Kiswahili']] }, 'app.currency': { label: 'Currency code', hint: 'e.g. KES', upper: true, pattern: /^[A-Z]{3}$/, patternMsg: 'Three capital letters, e.g. KES' },
  'app.termsVersion': { label: 'Terms version', hint: 'Digits and dots, e.g. 2.1', pattern: /^[0-9][0-9.]{0,9}$/, patternMsg: 'Digits and dots only, e.g. 2.1' }, 'app.privacyVersion': { label: 'Privacy policy version', hint: 'Digits and dots, e.g. 2.1', pattern: /^[0-9][0-9.]{0,9}$/, patternMsg: 'Digits and dots only, e.g. 2.1' },
  'app.referralReward': { label: 'Referral reward', min: 0, max: 100000, unit: 'KES', hint: 'Credited to the referrer; 0 = no reward' },
  'app.maintenance.enabled': { label: 'Maintenance banner', hint: 'Shows the message below at the top of the app' }, 'app.maintenance.message': { label: 'Maintenance message', area: true, max: 300 },
  'app.social.website': { label: 'Website', ...URLF }, 'app.social.facebook': { label: 'Facebook', ...URLF }, 'app.social.instagram': { label: 'Instagram', ...URLF }, 'app.social.tiktok': { label: 'TikTok', ...URLF }, 'app.social.x': { label: 'X (Twitter)', ...URLF }, 'app.social.youtube': { label: 'YouTube', ...URLF },
  'live.stunUrls': { label: 'STUN servers', list: 'stun', itemPattern: /^stuns?:\S+$/, itemMsg: 'Each must start with stun:', hint: 'Comma separated. Default: stun:stun.l.google.com:19302' },
  'live.turnUrls': { label: 'TURN servers', list: 'turn', itemPattern: /^turns?:\S+$/, itemMsg: 'Each must start with turn:', hint: 'Needed for most mobile networks. e.g. turn:turn.example.com:3478' },
  'live.turnUsername': { label: 'TURN username' }, 'live.turnCredential': { label: 'TURN password / credential' },
  'marketing.adPrices.home_hero': { label: 'Home hero banner', ...MONEY, hint: 'KES per day' }, 'marketing.adPrices.home_mid': { label: 'Home middle strip', ...MONEY, hint: 'KES per day' }, 'marketing.adPrices.explore': { label: 'Explore page', ...MONEY, hint: 'KES per day' }, 'marketing.adPrices.feed': { label: 'Feed', ...MONEY, hint: 'KES per day' }, 'marketing.adPrices.featured': { label: 'Featured product', ...MONEY, hint: 'KES per day' },
  'marketing.minDays': { label: 'Minimum days', min: 1, max: 90, int: true, unit: 'days' }, 'marketing.maxDays': { label: 'Maximum days', min: 1, max: 90, int: true, unit: 'days' }, 'app.company.dataProtectionRegNo': { label: 'Data protection registration no.', hint: 'ODPC registration' },
  'pricing.serviceFeePct': { label: 'Service fee', ...pct, hint: 'Charged to the customer on top of the order' }, 'pricing.roadFactor': { label: 'Road factor', min: 1, max: 3, step: 0.05, hint: 'Multiplies straight-line distance' }, 'pricing.roundTo': { label: 'Round prices to', min: 1, max: 1000, unit: 'KES' },
  'pricing.rushMultiplier': { label: 'Rush multiplier', min: 1, max: 5, step: 0.05 }, 'pricing.nightSurcharge': { label: 'Night surcharge', min: 0, unit: 'KES' }, 'pricing.nightStartHour': { label: 'Night starts (hour 0-23)', min: 0, max: 23, int: true }, 'pricing.nightEndHour': { label: 'Night ends (hour 0-23)', min: 0, max: 23, int: true },
  'pricing.rushHourSurcharge': { label: 'Rush-hour surcharge', min: 0, unit: 'KES' }, 'pricing.rushHours': { label: 'Rush hours', hint: 'From-to pairs, e.g. 7-9, 17-19' },
  'pricing.nearbyKm': { label: 'Short-hop distance', min: 0, max: 20, step: 0.1, unit: 'km' }, 'pricing.nearbyDiscountPct': { label: 'Short-hop discount', ...pct, hint: 'Off the base fare when the trip is within the short-hop distance' }, 'pricing.stopFee': { label: 'Extra stop fee', min: 0, unit: 'KES', hint: 'Per stop beyond two on multi-stop errands' },
  'orders.dispatchExpandAfterMin': { label: 'Widen search after', min: 0, unit: 'min', hint: '0 = never widen' }, 'orders.dispatchExpandKm': { label: 'Widened radius', min: 0, unit: 'km' }, 'orders.nearbyViewKm': { label: 'Riders can see jobs within', min: 0, unit: 'km' },
  'orders.serviceStart': { label: 'Deliveries start', hint: 'HH:MM', pattern: /^([01]\d|2[0-3]):[0-5]\d$/, patternMsg: 'Use HH:MM' }, 'orders.serviceEnd': { label: 'Deliveries end', hint: 'HH:MM', pattern: /^([01]\d|2[0-3]):[0-5]\d$/, patternMsg: 'Use HH:MM' },
  'orders.minWindowMinutes': { label: 'Shortest time window', min: 0, unit: 'min' }, 'orders.minLeadMinutes': { label: 'Earliest booking ahead', min: 0, unit: 'min' }, 'orders.maxDaysAhead': { label: 'Book up to', min: 1, max: 90, unit: 'days' }, 'orders.dispatchLeadMinutes': { label: 'Call riders before window', min: 0, unit: 'min' },
  'commission.starter': { label: 'Starter tier commission', ...pct, hint: 'Share the platform keeps' }, 'commission.pro': { label: 'Pro tier commission', ...pct }, 'commission.business': { label: 'Business tier commission', ...pct },
  'tiers.pro.minJobs': { label: 'Pro: minimum jobs', min: 0, int: true }, 'tiers.pro.minRating': { label: 'Pro: minimum rating', min: 0, max: 5, step: 0.1 }, 'tiers.business.minJobs': { label: 'Business: minimum jobs', min: 0, int: true }, 'tiers.business.minRating': { label: 'Business: minimum rating', min: 0, max: 5, step: 0.1 },
  'payouts.minAmount': { label: 'Minimum payout amount', min: 0, unit: 'KES', hint: 'Providers cannot request less' },
  'orders.cancelWindowMinutes': { label: 'Free cancel window', min: 0, max: 1440, unit: 'min' }, 'orders.dispatchRadiusKm': { label: 'Rider dispatch radius', min: 0.5, max: 200, unit: 'km', step: 0.5 },
  'orders.laundryPrepHours.standard': { label: 'Laundry turnaround: standard', min: 1, max: 500, unit: 'hours' }, 'orders.laundryPrepHours.express': { label: 'Laundry turnaround: express', min: 1, max: 500, unit: 'hours' },
  'orders.expressMultiplier': { label: 'Express multiplier', min: 1, max: 5, step: 0.05 }, 'orders.maxBudgetOverrunPct': { label: 'Max budget overrun', ...pct, hint: 'How far over a shopping budget an order may go' },
  'flags.liveEnabled': { label: 'Live streaming', hint: 'Providers can go live' }, 'flags.adsEnabled': { label: 'Ads & promotions', hint: 'Banners and paid promotions' }, 'flags.cashOnDelivery': { label: 'Cash on delivery' }, 'flags.walletEnabled': { label: 'Wallet payments' }, 'flags.registrationOpen': { label: 'New registrations', hint: 'Turn off to pause sign-ups' },
}
const MODE_F = [['label', 'Label', 'text'], ['emoji', 'Icon', 'text'], ['base', 'Base fee (KES)', 'number', { min: 0 }], ['perKm', 'Per km (KES)', 'number', { min: 0 }], ['freeKm', 'Free km', 'number', { min: 0, max: 100 }], ['maxKm', 'Max km', 'number', { min: 0, max: 1000 }], ['speed', 'Speed (km/h)', 'number', { min: 1, max: 200 }], ['note', 'Note', 'text']]
const TABS = [
  { id: 'app', label: 'Company & app', groups: ['app'] }, { id: 'pricing', label: 'Pricing', groups: ['pricing'] }, { id: 'modes', label: 'Delivery modes', groups: ['modes'] },
  { id: 'commission', label: 'Commission & tiers', groups: ['commission', 'tiers'] }, { id: 'payouts', label: 'Payouts & M-Pesa', groups: ['payouts'] },
  { id: 'payments', label: 'Payments', custom: true }, { id: 'orders', label: 'Orders', groups: ['orders'] }, { id: 'routing', label: 'Routing & speeds', groups: ['routing', 'speeds', 'geocoding'] },
  { id: 'live', label: 'Live streaming', groups: ['live'] }, { id: 'marketing', label: 'Ads & promotions', groups: ['marketing'] }, { id: 'flags', label: 'Feature flags', groups: ['flags'] },
]
const GROUP_TITLE = { app: 'App details', pricing: 'Delivery pricing', commission: 'Platform commission by tier', tiers: 'Tier requirements', payouts: 'Payouts', orders: 'Orders & dispatch', flags: 'Features', routing: 'Road routing', speeds: 'Travel speeds & dwell times', geocoding: 'Place search (geocoding)', live: 'Live streaming (WebRTC servers)', marketing: 'Promotion prices per day' }
const camel = (s) => human(s.replace(/([A-Z])/g, ' $1').toLowerCase())
const meta = (path) => M[path] || { label: camel(path.split('.').pop()) }
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v)
const clone = (v) => JSON.parse(JSON.stringify(v))
const get = (o, p) => p.split('.').reduce((a, k) => a?.[k], o)
const setIn = (o, p, v) => { const c = clone(o); const ks = p.split('.'); let t = c; ks.slice(0, -1).forEach((k) => { t = t[k] }); t[ks.at(-1)] = v; return c }

function leaves(v, base = '') { return isObj(v) ? Object.entries(v).flatMap(([k, x]) => leaves(x, base ? base + '.' + k : k)) : [[base, v]] }

// Validate leaf values against the field rules. Returns { 'group.path': message }.
function validate(group, draft, orig) {
  const er = {}
  const isNumField = Object.fromEntries(leaves(orig?.[group] ?? {}, group).map(([p, v]) => [p, typeof v === 'number']))
  for (const [p, v] of leaves(draft, group)) {
    const key = p.startsWith('modes.') ? null : p, m = key ? meta(key) : null
    if (!m) continue
    const path = key
    if (Array.isArray(v)) {
      if (m.itemPattern && v.some((x) => !m.itemPattern.test(String(x)))) er[path] = m.itemMsg
      continue
    }
    if (typeof v === 'number' || (v === '' && isNumField[p])) {
      if (v === '' || Number.isNaN(v)) er[path] = 'Enter a number'
      else if (m.min != null && v < m.min) er[path] = `Must be at least ${m.min}`
      else if (m.max != null && v > m.max) er[path] = `Must be at most ${m.max}`
      else if (m.int && !Number.isInteger(v)) er[path] = 'Whole numbers only'
    } else if (typeof v === 'string') {
      if (m.req && !v.trim()) er[path] = 'Required'
      else if (m.max && v.length > m.max) er[path] = `At most ${m.max} characters`
      else if (m.email && v && !/^\S+@\S+\.\S+$/.test(v)) er[path] = 'Enter a valid email address'
      else if (m.pattern && !m.pattern.test(v)) er[path] = m.patternMsg
      else if (v.length > 300) er[path] = 'At most 300 characters'
    }
  }
  if (group === 'pricing' && draft.nightStartHour === draft.nightEndHour) er['pricing.nightEndHour'] = 'Night end must differ from start'
  return er
}
const validateModes = (draft) => {
  const er = {}
  for (const [k, m] of Object.entries(draft)) for (const [f, , t, r] of MODE_F) {
    const v = m[f], p = `modes.${k}.${f}`
    if (t === 'number') { if (v === '' || Number.isNaN(v)) er[p] = 'Enter a number'; else if (r?.min != null && v < r.min) er[p] = `Min ${r.min}`; else if (r?.max != null && v > r.max) er[p] = `Max ${r.max}` }
    else if (v.length > 300) er[p] = 'Too long'
    if (f === 'label' && !String(v).trim()) er[p] = 'Required'
    if (f === 'emoji' && v.length > 8) er[p] = 'Max 8 characters'
  }
  return er
}

// Kenyan helper: 0712345678 / 712345678 / 254712345678 -> +254712345678
const kePhone = (v) => { const d = String(v).replace(/\D/g, ''); if (/^0[17]\d{8}$/.test(d)) return '+254' + d.slice(1); if (/^[17]\d{8}$/.test(d)) return '+254' + d; if (/^254[17]\d{8}$/.test(d)) return '+' + d; return null }
const listText = (v) => (v.length && Array.isArray(v[0]) ? v.map((x) => x.join('-')).join(', ') : v.join(', '))
const parseList = (t, like) => t.split(/[,\n]/).map((x) => x.trim()).filter(Boolean).map((x) => (Array.isArray(like?.[0]) ? x.split('-').map(Number) : x))

function NumText({ value, onChange, m, id, bad }) {
  const isNum = typeof value === 'number' || (value === '' && m.min !== undefined)
  const [txt, setTxt] = useState(null)             // local text while typing a number ("1." must stay "1.")
  const shown = isNum ? (txt !== null && (txt === '' ? value === '' : Number(txt) === value) ? txt : value ?? '') : value ?? ''
  const common = { id, 'aria-invalid': !!bad }
  if (Array.isArray(value)) return <input {...common} type="text" value={listText(value)} onChange={(e) => onChange(parseList(e.target.value, value))} onBlur={(e) => onChange(parseList(e.target.value, value))} />
  if (m.options) return <select {...common} value={value} onChange={(e) => onChange(e.target.value)}>{m.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
  if (m.area) return <textarea {...common} rows={3} value={value ?? ''} maxLength={m.max} onChange={(e) => onChange(e.target.value)} />
  if (isNum) return <div className="a-row" style={{ gap: 6 }}>
    <input {...common} type="text" inputMode={m.int ? 'numeric' : 'decimal'} autoComplete="off" value={shown}
      onChange={(e) => { const t = e.target.value.replace(m.int ? /[^0-9]/g : /[^0-9.]/g, '').replace(/(\..*)\./g, '$1'); setTxt(t); onChange(t === '' || t === '.' ? '' : Number(t)) }} onBlur={() => setTxt(null)} />
    {m.unit && <span className="mut sm">{m.unit}</span>}
  </div>
  if (m.tel) {
    const ke = value && kePhone(value)
    return <div>
      <input {...common} type="tel" inputMode="tel" autoComplete="tel" value={value ?? ''} placeholder="0712345678"
        onChange={(e) => onChange(e.target.value.replace(/[^0-9+\s\-()]/g, ''))} onBlur={(e) => onChange(e.target.value.replace(/[\s\-()]/g, ''))} />
      {ke && ke !== value && <button type="button" className="a-btn ghost sm" style={{ marginTop: 4 }} onClick={() => onChange(ke)}>Use {ke}</button>}
    </div>
  }
  return <input {...common} type={m.type || 'text'} inputMode={m.type === 'url' ? 'url' : m.type === 'email' ? 'email' : undefined} value={value ?? ''}
    onChange={(e) => onChange(m.upper ? e.target.value.toUpperCase() : e.target.value)} onBlur={(e) => (m.type === 'email' || m.type === 'url') && onChange(e.target.value.trim())} />
}

// Renders the leaves of one group, grouped by nested object
function Fields({ group, draft, onChange, errs }) {
  const walk = (obj, base) => {
    const entries = Object.entries(obj)
    const flat = entries.filter(([, v]) => !isObj(v)), nested = entries.filter(([, v]) => isObj(v))
    return <>
      {flat.length > 0 && <div className="a-form">{flat.map(([k, v]) => {
        const path = base ? base + '.' + k : k, full = group + '.' + path, m = meta(full)
        return typeof v === 'boolean'
          ? <Field key={k} label={m.label} hint={m.hint} error={errs[full]}><Switch on={v} onChange={(x) => onChange(path, x)} label={m.label} /></Field>
          : <Field key={k} label={m.label} hint={m.hint} error={errs[full]} className={m.area || m.list || (typeof v === 'string' && !m.type && /tagline|address|name$/i.test(k)) ? 'full' : ''}><NumText value={v} m={m} bad={errs[full]} onChange={(x) => onChange(path, x)} /></Field>
      })}</div>}
      {nested.map(([k, v]) => <div key={k} className="a-setgrp"><h3>{camel(k)}</h3>{walk(v, base ? base + '.' + k : k)}</div>)}
    </>
  }
  return walk(draft, '')
}

function ModesEditor({ draft, setDraft, errs }) {
  const ask = useConfirm()
  const upd = (k, f, v) => setDraft((d) => ({ ...d, [k]: { ...d[k], [f]: v } }))
  const [nk, setNk] = useState(''), [nkErr, setNkErr] = useState('')
  const add = () => {
    const key = nk.trim().toLowerCase().replace(/\s+/g, '_')
    if (!/^[a-z_]{2,20}$/.test(key)) return setNkErr('2-20 lowercase letters or underscores, e.g. scooter')
    if (draft[key]) return setNkErr('That mode already exists')
    setDraft((d) => ({ ...d, [key]: { label: key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()), emoji: '🚚', base: 100, perKm: 30, freeKm: 1, maxKm: 10, speed: 20, note: '' } })); setNk(''); setNkErr('')
  }
  const remove = async (k) => {
    if (Object.keys(draft).length <= 1) return
    if (await ask({ title: `Remove ${draft[k].label}?`, message: 'Customers will no longer be offered this mode. Existing orders keep their recorded mode. The change is applied when you press Save.', confirmLabel: 'Remove', danger: true })) setDraft((d) => { const c = { ...d }; delete c[k]; return c })
  }
  return <div className="a-stack" style={{ gap: 14 }}>
    {Object.entries(draft).map(([k, m]) => (
      <div key={k} className="a-setgrp" style={{ marginTop: 0 }}>
        <h3>{m.emoji} {m.label} <span className="mono xs mut">{k}</span> <button type="button" className="a-btn dsec sm" style={{ float: 'right' }} onClick={() => remove(k)} disabled={Object.keys(draft).length <= 1}>Remove</button></h3>
        <div className="a-form">{MODE_F.map(([f, l, t, r]) => {
          const p = `modes.${k}.${f}`
          return <Field key={f} label={l} error={errs[p]} className={f === 'note' ? 'full' : ''}>
            {t === 'number'
              ? <NumText m={{ ...r, min: r?.min ?? 0 }} value={m[f]} bad={errs[p]} onChange={(v) => upd(k, f, v)} />
              : <input aria-label={`${m.label} ${l}`} aria-invalid={!!errs[p]} type="text" value={m[f] ?? ''} onChange={(e) => upd(k, f, e.target.value)} />}
          </Field>
        })}</div>
      </div>))}
    <div className="a-setgrp"><h3>Add a delivery mode</h3>
      <div className="a-row a-wrap"><input style={{ maxWidth: 240 }} placeholder="key, e.g. scooter" aria-label="New mode key" value={nk} onChange={(e) => { setNk(e.target.value); setNkErr('') }} /><button type="button" className="a-btn sec" onClick={add}>＋ Add mode</button></div>
      {nkErr && <div className="a-errbox" role="alert" style={{ marginTop: 6 }}>{nkErr}</div>}
    </div>
  </div>
}

function MpesaMode() {
  const { data } = useApi('/config')
  const mode = data?.mpesaMode
  return <div className="a-setgrp"><h3>M-Pesa</h3>
    <KV items={[['Mode', mode ? <Badge tone={mode === 'production' ? 'green' : 'amber'}>{mode}</Badge> : '…'], ['Credentials', 'Edit them in the Payments tab (encrypted, never shown back)']]} />
    <div className="a-note" style={{ marginTop: 8 }}>M-Pesa mode and credentials are managed in <b>Settings → Payments → M-Pesa connection</b>. The <span className="mono">MPESA_MODE</span> environment variable is only the fallback.</div>
  </div>
}

function GroupsForm({ tab, settings, onSaved }) {
  const toast = useToast(), ask = useConfirm()
  const [draft, setDraft] = useState(() => clone(Object.fromEntries(tab.groups.map((g) => [g, settings[g]]))))
  const [errs, setErrs] = useState({}), [busy, setBusy] = useState(false)
  const orig = useMemo(() => clone(Object.fromEntries(tab.groups.map((g) => [g, settings[g]]))), [settings, tab])
  useEffect(() => { setDraft(clone(orig)); setErrs({}) }, [orig])
  const dirty = JSON.stringify(draft) !== JSON.stringify(orig)
  const save = async () => {
    let er = {}
    for (const g of tab.groups) er = { ...er, ...(g === 'modes' ? validateModes(draft.modes) : validate(g, draft[g], orig)) }
    setErrs(er)
    if (Object.keys(er).length) { toast.err(`Fix ${Object.keys(er).length} highlighted field(s) first`); return }
    const risky = tab.groups.includes('flags') && ['registrationOpen', 'cashOnDelivery', 'walletEnabled'].some((k) => draft.flags?.[k] === false && orig.flags[k] !== false)
    if (risky && !(await ask({ title: 'Turn this off?', message: 'Disabling registrations, cash on delivery or wallet payments takes effect immediately for all users.', confirmLabel: 'Save changes', danger: true }))) return
    setBusy(true)
    try {
      const body = clone(draft)
      if (body.modes) for (const k of Object.keys(orig.modes || {})) if (!(k in body.modes)) body.modes[k] = null
      const r = await api.put('/admin/settings', body); toast.ok('Settings saved'); onSaved(r) }
    catch (e) {
      toast.err(e)
      if (e.fields) setErrs(e.fields)
    } finally { setBusy(false) }
  }
  const onChange = (g) => (path, v) => setDraft((d) => ({ ...d, [g]: setIn(d[g], path, v) }))
  const unmatched = Object.entries(errs).filter(([k]) => !tab.groups.some((g) => k.startsWith(g + '.')))
  return <Card title={tab.groups.map((g) => GROUP_TITLE[g] || human(g)).join(' & ')} actions={<>
    {dirty && <span className="mut sm">Unsaved changes</span>}
    <button className="a-btn sec" disabled={!dirty || busy} onClick={() => { setDraft(clone(orig)); setErrs({}) }}>Reset</button>
    <button className="a-btn" disabled={!dirty || busy} onClick={save}>{busy ? 'Saving…' : 'Save changes'}</button></>}>
    <div className="a-stack" style={{ gap: 14 }}>
      {Object.keys(errs).length > 0 && <div className="a-errbox" role="alert">⚠️ {Object.keys(errs).length} field(s) need attention.{unmatched.map(([k, v]) => <div key={k}>{k}: {v}</div>)}</div>}
      {tab.groups.map((g) => g === 'modes'
        ? <ModesEditor key={g} draft={draft.modes} setDraft={(fn) => setDraft((d) => ({ ...d, modes: fn(d.modes) }))} errs={errs} />
        : <div key={g} className={tab.groups.length > 1 ? 'a-setgrp' : ''}>{tab.groups.length > 1 && <h3>{GROUP_TITLE[g]}</h3>}<Fields group={g} draft={draft[g]} onChange={onChange(g)} errs={errs} /></div>)}
      {tab.id === 'payouts' && <MpesaMode />}
    </div>
  </Card>
}

export default function Settings() {
  const [sp, setSp] = useSearchParams()
  const tabId = TABS.some((t) => t.id === sp.get('tab')) ? sp.get('tab') : 'app'
  const { data, error, loading, reload, setData } = useApi('/admin/settings')
  const tab = TABS.find((t) => t.id === tabId)
  return (
    <Page title="Settings" sub="Pricing, commission, payouts, feature flags and company details. Changes apply immediately and are audit-logged.">
      <Tabs value={tabId} onChange={(t) => setSp({ tab: t })} tabs={TABS.map((t) => ({ id: t.id, label: t.label }))} />
      {loading && !data ? <Loading /> : error && !data ? <ErrorBox error={error} onRetry={reload} /> : data && (tab.custom ? <PaymentsTab key={tabId} settings={data} onSaved={setData} /> : <GroupsForm key={tabId} tab={tab} settings={data} onSaved={setData} />)}
    </Page>
  )
}
