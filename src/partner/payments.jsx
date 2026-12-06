import React, { useState } from 'react'
import { useApi } from '../api/hooks'
import { Chips, Field, TextIn, Upload } from './ui'
import { Switch } from './ui'

/* ---------- validation (mirrors server/src/lib/payflow.js + vehicles.js) ---------- */
const TILL_RE = /^\d{5,7}$/
const phoneOk = (v) => /^(\+?254|0)?[17]\d{8}$/.test(String(v || '').replace(/\s/g, ''))
export function validatePayment(pay) {
  const e = {}
  const ms = pay?.methods || []
  ms.forEach((m, i) => {
    const k = `payment.methods.${i}.number`
    if (m.type === 'phone') { if (!phoneOk(m.number)) e[k] = 'Use 2547XXXXXXXX or 07XXXXXXXX' } else if (!TILL_RE.test(String(m.number || '').trim())) e[k] = (m.type === 'till' ? 'Till' : 'Paybill') + ' must be 5 to 7 digits'
  })
  if (pay?.collectMode === 'self' && !ms.length) e['payment.methods'] = 'Add the paybill, till or phone customers should pay'
  return e
}
export const MODE_NAMES = { foot: 'On foot', bicycle: 'Bicycle', boda: 'Boda boda', tuktuk: 'Tuk-tuk', mkokoteni: 'Handcart', pickup: 'Pickup', canter: 'Canter / lorry' }
const MOTOR = ['boda', 'tuktuk', 'pickup', 'canter']
export function validateVehicles(list, type) {
  const e = {}
  if (!list.length) e.vehicles = 'Add at least one vehicle'
  list.forEach((v, i) => {
    if (!v.mode) e[`vehicles.${i}.mode`] = 'Choose a vehicle type'
    if (MOTOR.includes(v.mode) && !String(v.plate || '').trim()) e[`vehicles.${i}.plate`] = 'Number plate is required'
    if (MOTOR.includes(v.mode) && !String(v.licenceNo || '').trim()) e[`vehicles.${i}.licenceNo`] = 'Driving licence number is required'
    if (v.insuranceExpiry && !/^\d{4}-\d{2}-\d{2}$/.test(v.insuranceExpiry)) e[`vehicles.${i}.insuranceExpiry`] = 'Pick a date'
    if (type === 'mover' && ['pickup', 'canter'].includes(v.mode) && !(Number(v.capacityKg) > 0)) e[`vehicles.${i}.capacityKg`] = 'Load capacity (kg) is required'
  })
  return e
}

/* ---------- how you get paid (explainer from platform settings) ---------- */
export function PayExplainer({ rider }) {
  const { data: c } = useApi('/payments/config')
  if (!c) return null
  const rel = c.release.itemsTo === 'pickup_confirmed' ? 'the moment the rider confirms pickup' : 'once the customer has received the order'
  const sp = { instant: 'paid out to your M-Pesa automatically', daily: `paid out to your M-Pesa once a day (after ${c.payout.dailyHour}:00)`, manual: 'paid out when you tap "Request payout"' }[c.payout.shop]
  return <div className="card stack pt-explain" data-testid="pay-explainer" style={{ background: 'var(--g-soft, #f0faf3)' }}>
    <b>💡 How you get paid</b>
    {rider ? <ul className="small" style={{ paddingLeft: 18, margin: 0 }}>
      <li>Your delivery earnings are added to your Shughuli wallet as soon as the customer confirms delivery.</li>
      <li>{c.payout.rider === 'instant' ? `A payout to your M-Pesa is created automatically after every delivery (minimum ${money0(c.payout.minRider)}).` : `Tap "Request pay" on the Earnings tab to move your wallet to M-Pesa (minimum ${money0(c.payout.minRider)}).`}</li>
      <li>If you buy goods with your own money, upload the shop receipt at pickup. Shughuli pays you back right away from the customer's held budget.</li>
    </ul> : <ul className="small" style={{ paddingLeft: 18, margin: 0 }}>
      <li><b>Paid by Shughuli:</b> the customer pays Shughuli. Your share of the goods is released to your wallet {rel}, and is {sp}.</li>
      {c.collection.mode === 'shop_choice' && c.collection.allowSelfCollect && <li><b>Paid directly:</b> customers pay your own paybill/till. Shughuli only charges delivery and its service fee. You confirm payment in the app before the rider takes the goods.</li>}
      {c.commission && <li>Shughuli keeps {c.commission.starter}% to start, falling to {c.commission.business}% as you grow (on goods paid through Shughuli).</li>}
      <li>Minimum payout: {money0(c.payout.minShop)}.</li>
    </ul>}
  </div>
}
const money0 = (n) => 'KES ' + Number(n || 0).toLocaleString('en-KE')

/* ---------- shop payments section ---------- */
export function SecPayment({ f, set, err = {} }) {
  const { data: c } = useApi('/payments/config')
  const pay = f.payment || { collectMode: 'platform', methods: [] }
  const sp = (p) => set({ payment: { ...pay, ...p } })
  const canSelf = c?.collection.mode === 'shop_choice' && c?.collection.allowSelfCollect
  const setM = (i, p) => sp({ methods: pay.methods.map((m, j) => (j === i ? { ...m, ...p } : m)) })
  const add = (type) => sp({ methods: [...pay.methods, type === 'paybill' ? { type, number: '', account: '' } : type === 'till' ? { type, number: '' } : { type, number: '', name: '' }] })
  return <div className="stack">
    <PayExplainer />
    {c && !canSelf && <p className="small muted">Right now all customers pay Shughuli and you are paid from there. If you already have your own paybill/till, you can save it here so it is ready when direct payments are switched on.</p>}
    <Field label="Who should collect the customer's money for goods?">
      <div className="stack">
        {[['platform', 'Shughuli collects (recommended)', 'Customer pays Shughuli. Your money is released to your wallet and paid out to your M-Pesa.'],
          ['self', 'I collect on my own paybill / till', 'Customer pays you directly with M-Pesa. Shughuli only charges delivery + service fee. You confirm payment before the rider takes the goods.']].map(([v, t, d]) => (
          <label key={v} className="card row gap10" style={{ alignItems: 'flex-start', cursor: 'pointer', borderColor: pay.collectMode === v ? 'var(--g)' : undefined, opacity: v === 'self' && !canSelf && c ? 0.75 : 1 }}>
            <input type="radio" name="collect" checked={pay.collectMode === v} onChange={() => sp({ collectMode: v })} style={{ width: 'auto', marginTop: 4 }} /><span><b>{t}</b><br /><small className="muted">{d}</small></span>
          </label>))}
      </div>
    </Field>
    {pay.collectMode === 'self' && c && !canSelf && <p className="pill-note">Direct collection is not enabled by Shughuli yet, so orders will still be paid through Shughuli until it is.</p>}
    <div className="stack" data-testid="pay-methods">
      <b>Your payment details</b>
      {err['payment.methods'] && <small className="err">{err['payment.methods']}</small>}
      {pay.methods.map((m, i) => (
        <div key={i} className="card stack">
          <div className="row between"><b>{{ paybill: 'Paybill', till: 'Till number (Buy Goods)', phone: 'Phone (Send Money)' }[m.type]}</b><button type="button" className="linkbtn" onClick={() => sp({ methods: pay.methods.filter((_, j) => j !== i) })}>Remove</button></div>
          <TextIn label={m.type === 'phone' ? 'M-Pesa phone number' : m.type === 'till' ? 'Till number' : 'Paybill number'} req inputMode="numeric" value={m.number} onChange={(v) => setM(i, { number: v })} error={err[`payment.methods.${i}.number`]} placeholder={m.type === 'phone' ? '07XX XXX XXX' : '5 to 7 digits'} />
          {m.type === 'paybill' && <TextIn label="Account name / number" value={m.account} onChange={(v) => setM(i, { account: v })} hint="Customers will be told to use their order code as the account." />}
          {m.type === 'phone' && <TextIn label="Registered name" value={m.name} onChange={(v) => setM(i, { name: v })} />}
        </div>))}
      <div className="row gap10" style={{ flexWrap: 'wrap' }}>
        {[['paybill', '+ Paybill'], ['till', '+ Till'], ['phone', '+ Phone']].map(([t, l]) => <button key={t} type="button" className="btn ghost sm" onClick={() => add(t)}>{l}</button>)}
      </div>
    </div>
  </div>
}

/* ---------- rider vehicles ---------- */
export function SecVehicles({ f, set, err = {}, modes }) {
  const list = f.vehicles || []
  const upd = (i, p) => set({ vehicles: list.map((v, j) => (j === i ? { ...v, ...p } : v)) })
  const add = () => set({ vehicles: [...list, { id: undefined, mode: '', plate: '', makeModel: '', color: '', licenceNo: '', insuranceExpiry: '', capacityKg: '', photoUrl: '' }] })
  return <div className="stack" data-testid="vehicles">
    <p className="small muted">Add every vehicle you ride or drive. When you go online you choose which one you are using today and you will only see jobs it can carry. Customers see the plate of the active vehicle.</p>
    {err.vehicles && <small className="err">{err.vehicles}</small>}
    {list.map((v, i) => {
      const motor = MOTOR.includes(v.mode)
      return <div key={v.id || i} className="card stack" data-testid={'vehicle-' + i}>
        <div className="row between"><b>Vehicle {i + 1}{v.mode ? ' · ' + MODE_NAMES[v.mode] : ''}</b>{list.length > 1 && <button type="button" className="linkbtn" onClick={() => set({ vehicles: list.filter((_, j) => j !== i) })}>Remove</button>}</div>
        <Field label="Type" req error={err[`vehicles.${i}.mode`]}><Chips single options={modes.map(([id, label]) => ({ id, label }))} value={v.mode} onChange={(m) => upd(i, { mode: m })} /></Field>
        {motor && <div className="pt-two">
          <TextIn label="Number plate" req value={v.plate} onChange={(x) => upd(i, { plate: x.toUpperCase() })} error={err[`vehicles.${i}.plate`]} placeholder="KMEA 123A" />
          <TextIn label="Driving licence no." req value={v.licenceNo} onChange={(x) => upd(i, { licenceNo: x })} error={err[`vehicles.${i}.licenceNo`]} />
        </div>}
        <div className="pt-two">
          <TextIn label="Make / model" value={v.makeModel} onChange={(x) => upd(i, { makeModel: x })} placeholder="Boxer 150" />
          <TextIn label="Colour" value={v.color} onChange={(x) => upd(i, { color: x })} />
        </div>
        <div className="pt-two">
          {motor && <TextIn label="Insurance expiry" type="date" value={v.insuranceExpiry} onChange={(x) => upd(i, { insuranceExpiry: x })} error={err[`vehicles.${i}.insuranceExpiry`]} />}
          <TextIn label="Load capacity (kg)" type="number" min="1" value={v.capacityKg} onChange={(x) => upd(i, { capacityKg: x })} error={err[`vehicles.${i}.capacityKg`]} />
        </div>
        <Upload label="Photo of the vehicle" value={v.photoUrl} onChange={(u) => upd(i, { photoUrl: u })} compact />
      </div>
    })}
    <button type="button" className="btn ghost" onClick={add}>+ Add another vehicle</button>
  </div>
}
