import React, { useEffect, useMemo, useState } from 'react'
import { api } from '../../api/client'
import { useApi } from '../../api/hooks'
import { Badge, Card, ErrorBox, Field, KV, Loading, Page, Switch, Tabs, errText, human, useConfirm, useToast } from '../ui'
import { useSearchParams } from 'react-router-dom'

// Field metadata: label, hint, unit and client-side bounds (mirrors the server zod schema; the server remains the authority).
const pct = { min: 0, max: 100, unit: '%' }
const M = {
  'app.name': { label: 'App name', req: true, max: 60 }, 'app.tagline': { label: 'Tagline' }, 'app.city': { label: 'Launch city' },
  'app.supportPhone': { label: 'Support phone', hint: 'e.g. 0700 000 000', type: 'tel' }, 'app.whatsapp': { label: 'Support WhatsApp', type: 'tel' }, 'app.email': { label: 'Support email', type: 'email', email: true },
  'app.company.name': { label: 'Company name' }, 'app.company.address': { label: 'Company address' }, 'app.company.kraPin': { label: 'KRA PIN', hint: 'e.g. P051234567X', pattern: /^$|^[AP]\d{9}[A-Z]$/i, patternMsg: 'KRA PIN looks like P051234567X' }, 'app.company.dataProtectionRegNo': { label: 'Data protection registration no.', hint: 'ODPC registration' },
  'pricing.serviceFeePct': { label: 'Service fee', ...pct, hint: 'Charged to the customer on top of the order' }, 'pricing.roadFactor': { label: 'Road factor', min: 1, max: 3, step: 0.05, hint: 'Multiplies straight-line distance' }, 'pricing.roundTo': { label: 'Round prices to', min: 1, max: 1000, unit: 'KES' },
  'pricing.rushMultiplier': { label: 'Rush multiplier', min: 1, max: 5, step: 0.05 }, 'pricing.nightSurcharge': { label: 'Night surcharge', min: 0, unit: 'KES' }, 'pricing.nightStartHour': { label: 'Night starts (hour 0-23)', min: 0, max: 23, int: true }, 'pricing.nightEndHour': { label: 'Night ends (hour 0-23)', min: 0, max: 23, int: true },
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
  { id: 'orders', label: 'Orders', groups: ['orders'] }, { id: 'flags', label: 'Feature flags', groups: ['flags'] },
]
const GROUP_TITLE = { app: 'App details', pricing: 'Delivery pricing', commission: 'Platform commission by tier', tiers: 'Tier requirements', payouts: 'Payouts', orders: 'Orders & dispatch', flags: 'Features' }
const camel = (s) => human(s.replace(/([A-Z])/g, ' $1').toLowerCase())
const meta = (path) => M[path] || { label: camel(path.split('.').pop()) }
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v)
const clone = (v) => JSON.parse(JSON.stringify(v))
const get = (o, p) => p.split('.').reduce((a, k) => a?.[k], o)
const setIn = (o, p, v) => { const c = clone(o); const ks = p.split('.'); let t = c; ks.slice(0, -1).forEach((k) => { t = t[k] }); t[ks.at(-1)] = v; return c }

function leaves(v, base = '') { return isObj(v) ? Object.entries(v).flatMap(([k, x]) => leaves(x, base ? base + '.' + k : k)) : [[base, v]] }

// Validate leaf values against the field rules. Returns { 'group.path': message }.
function validate(group, draft) {
  const er = {}
  for (const [p, v] of leaves(draft, group)) {
    const key = p.startsWith('modes.') ? null : p, m = key ? meta(key) : null
    if (!m) continue
    const path = key
    if (typeof v === 'number' || v === '') {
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

function NumText({ value, onChange, m, id, bad }) {
  const isNum = typeof value === 'number' || value === ''
  return <div className="a-row" style={{ gap: 6 }}>
    <input id={id} aria-invalid={!!bad} type={isNum ? 'number' : m.type || 'text'} step={m.step ?? (m.int ? 1 : 'any')} min={m.min} max={m.max} value={value ?? ''}
      onChange={(e) => onChange(isNum ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)} />
    {m.unit && <span className="mut sm">{m.unit}</span>}
  </div>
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
          : <Field key={k} label={m.label} hint={m.hint} error={errs[full]} className={typeof v === 'string' && !m.type && /tagline|address|name$/i.test(k) ? 'full' : ''}><NumText value={v} m={m} bad={errs[full]} onChange={(x) => onChange(path, x)} /></Field>
      })}</div>}
      {nested.map(([k, v]) => <div key={k} className="a-setgrp"><h3>{camel(k)}</h3>{walk(v, base ? base + '.' + k : k)}</div>)}
    </>
  }
  return walk(draft, '')
}

function ModesEditor({ draft, setDraft, errs }) {
  const upd = (k, f, v) => setDraft((d) => ({ ...d, [k]: { ...d[k], [f]: v } }))
  return <div className="a-stack" style={{ gap: 14 }}>
    {Object.entries(draft).map(([k, m]) => (
      <div key={k} className="a-setgrp" style={{ marginTop: 0 }}>
        <h3>{m.emoji} {m.label} <span className="mono xs mut">{k}</span></h3>
        <div className="a-form">{MODE_F.map(([f, l, t, r]) => {
          const p = `modes.${k}.${f}`
          return <Field key={f} label={l} error={errs[p]} className={f === 'note' ? 'full' : ''}>
            <input aria-label={`${m.label} ${l}`} aria-invalid={!!errs[p]} type={t} {...(r || {})} step="any" value={m[f] ?? ''} onChange={(e) => upd(k, f, t === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)} />
          </Field>
        })}</div>
      </div>))}
  </div>
}

function MpesaMode() {
  const { data } = useApi('/config')
  const mode = data?.mpesaMode
  return <div className="a-setgrp"><h3>M-Pesa</h3>
    <KV items={[['Mode', mode ? <Badge tone={mode === 'production' ? 'green' : 'amber'}>{mode}</Badge> : '…'], ['Credentials', 'Managed through server environment variables (never shown here)']]} />
    <div className="a-note" style={{ marginTop: 8 }}>The M-Pesa mode (mock / sandbox / production) is set by the <span className="mono">MPESA_MODE</span> environment variable on the server and cannot be changed from the console.</div>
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
    for (const g of tab.groups) er = { ...er, ...(g === 'modes' ? validateModes(draft.modes) : validate(g, draft[g])) }
    setErrs(er)
    if (Object.keys(er).length) { toast.err(`Fix ${Object.keys(er).length} highlighted field(s) first`); return }
    const risky = tab.groups.includes('flags') && ['registrationOpen', 'cashOnDelivery', 'walletEnabled'].some((k) => draft.flags?.[k] === false && orig.flags[k] !== false)
    if (risky && !(await ask({ title: 'Turn this off?', message: 'Disabling registrations, cash on delivery or wallet payments takes effect immediately for all users.', confirmLabel: 'Save changes', danger: true }))) return
    setBusy(true)
    try { const r = await api.put('/admin/settings', draft); toast.ok('Settings saved'); onSaved(r) }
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
      {loading && !data ? <Loading /> : error && !data ? <ErrorBox error={error} onRetry={reload} /> : data && <GroupsForm key={tabId} tab={tab} settings={data} onSaved={setData} />}
    </Page>
  )
}
