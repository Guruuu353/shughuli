import React, { useEffect, useState } from 'react'
import { api } from '../../../api/client'
import { useApi } from '../../../api/hooks'
import { Badge, Card, ErrorBox, Field, KV, Loading, Seg, Switch, useToast } from '../../ui'

const clone = (v) => JSON.parse(JSON.stringify(v))
const setIn = (o, p, v) => { const c = clone(o); const ks = p.split('.'); let t = c; ks.slice(0, -1).forEach((k) => { t = t[k] }); t[ks.at(-1)] = v; return c }

// Radio list where every option explains itself in plain language.
function Choice({ label, value, onChange, options, hint }) {
  return <fieldset className="a-setgrp" style={{ marginTop: 0, border: 0, padding: 0 }}>
    <legend><b>{label}</b></legend>
    {hint && <div className="mut sm" style={{ marginBottom: 6 }}>{hint}</div>}
    <div className="a-stack" style={{ gap: 6 }}>
      {options.map(([v, title, desc]) => (
        <label key={v} className="a-row" style={{ gap: 10, alignItems: 'flex-start', padding: '8px 10px', border: '1px solid ' + (value === v ? 'var(--pri)' : 'var(--bd, #ddd)'), borderRadius: 10, cursor: 'pointer' }}>
          <input type="radio" name={label} checked={value === v} onChange={() => onChange(v)} style={{ marginTop: 3, width: 'auto' }} />
          <span><b>{title}</b><div className="mut sm">{desc}</div></span>
        </label>
      ))}
    </div>
  </fieldset>
}
const Num = ({ label, hint, value, onChange, unit, ...rest }) => (
  <Field label={label} hint={hint}><div className="a-row" style={{ gap: 6 }}><input type="number" min="0" step="any" value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))} {...rest} />{unit && <span className="mut sm">{unit}</span>}</div></Field>
)

function Rules({ settings, onSaved }) {
  const toast = useToast()
  const [d, setD] = useState(() => clone(settings.payments))
  const [busy, setBusy] = useState(false)
  useEffect(() => setD(clone(settings.payments)), [settings.payments])
  const dirty = JSON.stringify(d) !== JSON.stringify(settings.payments)
  const set = (p) => (v) => setD((x) => setIn(x, p, v))
  const save = async () => { setBusy(true); try { onSaved(await api.put('/admin/settings/payments', d)); toast.ok('Payment rules saved') } catch (e) { toast.err(e) } finally { setBusy(false) } }
  return <Card title="How money moves" actions={<><button className="a-btn sec" disabled={!dirty || busy} onClick={() => setD(clone(settings.payments))}>Reset</button><button className="a-btn" disabled={!dirty || busy} onClick={save}>{busy ? 'Saving…' : 'Save rules'}</button></>}>
    <div className="a-stack" style={{ gap: 18 }}>
      <Choice label="Who collects the customer's money?" value={d.collection.mode} onChange={set('collection.mode')} options={[
        ['platform', 'Everyone pays Shughuli (recommended)', 'The customer pays items + delivery to Shughuli. We hold it safely (escrow) and release it to the shop and rider. Simplest for customers.'],
        ['shop_choice', 'Each shop chooses', 'Shops that already have their own paybill/till can ask customers to pay the items directly to them. Shughuli then only charges delivery and the service fee.'],
      ]} />
      {d.collection.mode === 'shop_choice' && <div className="a-stack" style={{ gap: 8, paddingLeft: 12 }}>
        <Field label="Allow shops to collect their own money" hint="If off, shops that picked 'self' are still paid through Shughuli."><Switch on={d.collection.allowSelfCollect} onChange={set('collection.allowSelfCollect')} label="Allow self-collect" /></Field>
        <Choice label="Commission on directly-paid goods" value={d.collection.directCommission} onChange={set('collection.directCommission')} options={[
          ['none', 'No commission on goods', 'Shughuli earns only from delivery and the service fee on these orders.'],
          ['wallet_debit', 'Deduct from the shop wallet', "The normal commission % is taken from the shop's Shughuli wallet (it can go negative until the shop's next sale)."]]} />
        <Field label="Riders may confirm direct payments" hint="Normally only the shop confirms it received the money. Turn on to let the rider confirm too."><Switch on={d.collection.riderMayConfirmDirect} onChange={set('collection.riderMayConfirmDirect')} label="Rider can confirm" /></Field>
      </div>}
      <Choice label="When is the shop's item money released?" value={d.release.itemsTo} onChange={set('release.itemsTo')} options={[
        ['pickup_confirmed', 'When the rider picks up (recommended)', 'The shop is paid the moment the rider confirms they collected the goods. Shops get paid fast and trust the platform.'],
        ['delivery', 'When the customer receives it', 'Money stays in escrow until the handover code is entered. Safer for disputes, slower for shops.']]} />
      <Choice label="How does the rider prove pickup?" value={d.release.pickupCheck} onChange={set('release.pickupCheck')} options={[
        ['optional', 'Rider taps "goods received"', 'If a pickup code is typed it must be right, otherwise the tap is enough.'],
        ['either', "Shop's code OR a 'goods received' tap", 'The rider must do one of the two explicitly.'],
        ['code', "Shop's pickup code required", 'Strictest: the shop shows a 4-digit code in its app and the rider must enter it.']]} />
      <Field label="Riders buying from non-partner shops must upload a receipt" hint="Required before we reimburse their cash/M-Pesa from the held budget."><Switch on={d.release.requireReceiptCustom} onChange={set('release.requireReceiptCustom')} label="Receipt required" /></Field>
      <Choice label="Shop payouts" value={d.payout.shop} onChange={set('payout.shop')} options={[
        ['instant', 'Instant', 'A payout is created automatically as soon as money is released to the shop.'],
        ['daily', 'Daily', 'One payout per shop per day, created after the hour below.'],
        ['manual', 'Manual', 'Shops press "Request payout" themselves.']]} />
      {d.payout.shop === 'daily' && <Num label="Daily payout hour (0-23, Nairobi)" value={d.payout.dailyHour} onChange={set('payout.dailyHour')} max="23" step="1" />}
      <Choice label="Rider payouts" value={d.payout.rider} onChange={set('payout.rider')} options={[
        ['request', 'Rider requests pay', 'Earnings land in the rider wallet at delivery; the rider taps "Request pay".'],
        ['instant', 'Instant', 'A pending payout is created automatically after every delivery.']]} />
      <div className="a-form">
        <Num label="Minimum shop payout" unit="KES" value={d.payout.minShop} onChange={set('payout.minShop')} />
        <Num label="Minimum rider payout" unit="KES" value={d.payout.minRider} onChange={set('payout.minRider')} />
      </div>
      <Field label="Pay automatically via B2C" hint="When B2C is set up, auto-created payouts are sent without an admin pressing Pay."><Switch on={d.payout.autoB2c} onChange={set('payout.autoB2c')} label="Auto B2C" /></Field>
      <Field label="Show commission rates to partners" hint="Partner apps explain the % Shughuli keeps."><Switch on={d.display.showCommission} onChange={set('display.showCommission')} label="Show commission" /></Field>
      <Field label="Show 'Where your money goes' to customers" hint="Breakdown at checkout and tracking."><Switch on={d.display.showBreakdown} onChange={set('display.showBreakdown')} label="Show breakdown" /></Field>
    </div>
  </Card>
}

function Secret({ label, value, onChange, placeholder, saved }) {
  return <Field label={label} hint={saved ? `Saved: ${saved}. Leave blank to keep it.` : 'Not set'}><input type="password" autoComplete="new-password" value={value} placeholder={placeholder || (saved ? 'Enter a new value to replace' : '')} onChange={(e) => onChange(e.target.value)} /></Field>
}

function Mpesa() {
  const toast = useToast()
  const { data, error, loading, reload, setData } = useApi('/admin/payments/mpesa-settings')
  const [f, setF] = useState(null)
  const [busy, setBusy] = useState('')
  const [phone, setPhone] = useState('')
  const [res, setRes] = useState(null)
  useEffect(() => { if (data) setF({ mode: data.mode, shortcode: data.shortcode, transactionType: data.transactionType, consumerKey: '', consumerSecret: '', passkey: '', b2c: { shortcode: data.b2c.shortcode, initiatorName: data.b2c.initiatorName, securityCredential: '', commandId: data.b2c.commandId } }) }, [data])
  if (loading && !data) return <Loading />
  if (error && !data) return <ErrorBox error={error} onRetry={reload} />
  if (!f) return null
  const up = (k) => (v) => setF((x) => ({ ...x, [k]: v })), upb = (k) => (v) => setF((x) => ({ ...x, b2c: { ...x.b2c, [k]: v } }))
  const save = async () => {
    setBusy('save')
    try {
      const body = { mode: f.mode, shortcode: f.shortcode, transactionType: f.transactionType, b2c: { shortcode: f.b2c.shortcode, initiatorName: f.b2c.initiatorName, commandId: f.b2c.commandId } }
      for (const k of ['consumerKey', 'consumerSecret', 'passkey']) if (f[k]) body[k] = f[k]
      if (f.b2c.securityCredential) body.b2c.securityCredential = f.b2c.securityCredential
      setData(await api.put('/admin/payments/mpesa-settings', body)); toast.ok('M-Pesa settings saved')
    } catch (e) { toast.err(e) } finally { setBusy('') }
  }
  const testConn = async () => { setBusy('conn'); try { setRes(await api.post('/admin/payments/mpesa/test-connection', {})) } catch (e) { toast.err(e) } finally { setBusy('') } }
  const testStk = async () => {
    setBusy('stk'); setRes(null)
    try {
      const p = await api.post('/admin/payments/mpesa/test-stk', phone ? { phone } : {})
      setRes({ ok: true, message: `Prompt sent to ${p.phone} (KES 1). Waiting for the result…` })
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 2000))
        const s = await api.get('/admin/payments/mpesa/test-stk/' + p.id)
        if (s.status === 'success') { setRes({ ok: true, message: `Payment confirmed${s.mpesaReceipt ? ' (receipt ' + s.mpesaReceipt + ')' : ''}. Your setup works.` }); reload(); return }
        if (['failed', 'cancelled'].includes(s.status)) { setRes({ ok: false, message: `Prompt ${s.status}${s.resultDesc ? ': ' + s.resultDesc : ''}` }); return }
      }
      setRes({ ok: false, message: 'No answer yet. Check your phone and the payments list.' })
    } catch (e) { toast.err(e) } finally { setBusy('') }
  }
  const copy = (t) => { try { navigator.clipboard.writeText(t); toast.ok('Copied') } catch { toast.info(t) } }
  return <div className="a-stack" style={{ gap: 14 }}>
    <Card title="Connection status">
      <div className="a-stack" style={{ gap: 6 }} data-testid="mpesa-checklist">
        {data.checks.map((c) => <div key={c.key} className="a-row" style={{ gap: 8 }}><span>{c.ok ? '✅' : c.level === 'info' ? 'ℹ️' : c.level === 'warn' ? '⚠️' : '❌'}</span><span>{c.label}</span></div>)}
        <div className="mut sm">Last successful M-Pesa payment: {data.lastSuccessfulPaymentAt ? new Date(data.lastSuccessfulPaymentAt).toLocaleString('en-KE') : 'none yet'}</div>
      </div>
      <KV items={[['Effective mode', <Badge tone={data.effectiveMode === 'production' ? 'green' : 'amber'}>{data.effectiveMode}</Badge>], ['Mode source', data.modeSource === 'db' ? 'This page' : `Server environment (${data.envMode})`],
        ['Callback URL', <span className="a-row" style={{ gap: 6 }}><span className="mono xs" style={{ wordBreak: 'break-all' }}>{data.callbackUrl}</span><button className="a-btn sm sec" onClick={() => copy(data.callbackUrl)}>Copy</button></span>],
        ['B2C result URL', <span className="mono xs" style={{ wordBreak: 'break-all' }}>{data.b2cResultUrl}</span>]]} />
      <div className="mut sm" style={{ marginTop: 6 }}>Register the callback URL in your Daraja app. It contains a secret generated for you; keep it private.</div>
    </Card>
    <Card title="Credentials" actions={<button className="a-btn" onClick={save} disabled={!!busy}>{busy === 'save' ? 'Saving…' : 'Save M-Pesa settings'}</button>}>
      <div className="a-stack" style={{ gap: 12 }}>
        <Field label="Mode" hint="Mock = no real money, payments auto-succeed. Sandbox = Safaricom test. Production = real money. Empty = follow the server environment.">
          <Seg options={[['', 'Server default'], ['mock', 'Mock'], ['sandbox', 'Sandbox'], ['production', 'Production']]} value={f.mode} onChange={up('mode')} /></Field>
        <div className="a-form">
          <Field label="Shortcode (paybill / till)"><input inputMode="numeric" value={f.shortcode} onChange={(e) => up('shortcode')(e.target.value)} placeholder="174379" /></Field>
          <Field label="Transaction type"><select value={f.transactionType} onChange={(e) => up('transactionType')(e.target.value)}><option value="">Default (paybill)</option><option value="CustomerPayBillOnline">Paybill</option><option value="CustomerBuyGoodsOnline">Till (buy goods)</option></select></Field>
          <Secret label="Consumer key" value={f.consumerKey} onChange={up('consumerKey')} saved={data.consumerKey} />
          <Secret label="Consumer secret" value={f.consumerSecret} onChange={up('consumerSecret')} saved={data.consumerSecret} />
          <Secret label="STK passkey" value={f.passkey} onChange={up('passkey')} saved={data.passkey} />
        </div>
        <div className="a-setgrp"><h3>Payouts to riders and shops (B2C, optional)</h3>
          <div className="mut sm" style={{ marginBottom: 6 }}>With these set, "Pay" in the payout queue sends the money through M-Pesa. Without them you pay manually and record the reference.</div>
          <div className="a-form">
            <Field label="B2C shortcode"><input inputMode="numeric" value={f.b2c.shortcode} onChange={(e) => upb('shortcode')(e.target.value)} /></Field>
            <Field label="Initiator name"><input value={f.b2c.initiatorName} onChange={(e) => upb('initiatorName')(e.target.value)} /></Field>
            <Secret label="Security credential" value={f.b2c.securityCredential} onChange={upb('securityCredential')} saved={data.b2c.securityCredential} />
          </div></div>
        <div className="mut sm">Secrets are encrypted before they are stored and are never shown again; only the last 4 characters are displayed.</div>
      </div>
    </Card>
    <Card title="Test it">
      <div className="a-row a-wrap" style={{ gap: 8 }}>
        <button className="a-btn sec" onClick={testConn} disabled={!!busy}>{busy === 'conn' ? 'Testing…' : 'Test connection'}</button>
        <input style={{ width: 180 }} inputMode="tel" placeholder="My phone (07…)" value={phone} onChange={(e) => setPhone(e.target.value)} aria-label="Phone for test prompt" />
        <button className="a-btn" onClick={testStk} disabled={!!busy}>{busy === 'stk' ? 'Waiting…' : 'Send test STK (KES 1) to my phone'}</button>
      </div>
      {res && <div className={res.ok ? 'a-note' : 'a-errbox'} role="status" style={{ marginTop: 10 }} data-testid="mpesa-test-result">{res.ok ? '✅' : '⚠️'} {res.message}</div>}
      <div className="mut sm" style={{ marginTop: 6 }}>"Test connection" asks Safaricom for an access token. Save your changes first.</div>
    </Card>
  </div>
}

function Costs({ settings, onSaved }) {
  const toast = useToast()
  const [d, setD] = useState(() => clone(settings.costs)), [busy, setBusy] = useState(false)
  useEffect(() => setD(clone(settings.costs)), [settings.costs])
  const dirty = JSON.stringify(d) !== JSON.stringify(settings.costs)
  const save = async () => { setBusy(true); try { onSaved(await api.put('/admin/settings/costs', d)); toast.ok('Cost assumptions saved') } catch (e) { toast.err(e) } finally { setBusy(false) } }
  return <Card title="Rider cost assumptions" actions={<button className="a-btn" disabled={!dirty || busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>}>
    <div className="mut sm" style={{ marginBottom: 8 }}>Used by the "Rider operations & costs" report to estimate fuel, labour and upkeep per trip.</div>
    <div className="a-form">
      <Num label="Fuel price" unit="KES / litre" value={d.fuelPricePerLitre} onChange={(v) => setD({ ...d, fuelPricePerLitre: v })} />
      <Num label="Labour rate" unit="KES / hour online" value={d.laborRatePerHour} onChange={(v) => setD({ ...d, laborRatePerHour: v })} />
      <Num label="Maintenance" unit="KES / km (motorised)" value={d.maintenancePerKm} onChange={(v) => setD({ ...d, maintenancePerKm: v })} />
    </div>
    <div className="a-setgrp"><h3>Fuel economy (km per litre, 0 = no fuel)</h3><div className="a-form">
      {Object.entries(d.kmPerLitre).map(([m, v]) => <Num key={m} label={m} unit="km/L" value={v} onChange={(x) => setD({ ...d, kmPerLitre: { ...d.kmPerLitre, [m]: x } })} />)}
    </div></div>
  </Card>
}

export default function PaymentsTab({ settings, onSaved }) {
  const [sec, setSec] = useState('rules')
  return <div className="a-stack" style={{ gap: 14 }}>
    <Seg options={[['rules', 'How money moves'], ['mpesa', 'M-Pesa connection'], ['costs', 'Rider costs']]} value={sec} onChange={setSec} />
    {sec === 'rules' && <Rules settings={settings} onSaved={onSaved} />}
    {sec === 'mpesa' && <Mpesa />}
    {sec === 'costs' && <Costs settings={settings} onSaved={onSaved} />}
  </div>
}
