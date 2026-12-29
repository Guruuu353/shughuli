import React, { useMemo, useState } from 'react'
import { MENUS } from './menus'
import { CATEGORIES } from './categories'
import { Area, Chips, Field, HoursEditor, PinPicker, TextIn, Upload, defaultHours } from './ui'
import { money } from './lib'
import { SecVehicles } from './payments'
import { BIZ_FIELDS, GENERAL_FIELDS } from './bizFields'

export const TYPES = {
  shop: { label: 'Shop / Seller', emoji: '🏪', blurb: 'Grocery, hardware, agrovet, pharmacy, gas, food, gifts… Customers order from your price list and a rider delivers.', agreement: 'provider-agreement', verb: 'business' },
  laundry: { label: 'Laundry', emoji: '🧺', blurb: 'Wash, dry-clean and iron. Riders collect from customers and bring the clothes to you.', agreement: 'provider-agreement', verb: 'business' },
  service: { label: 'Service pro', emoji: '🛠️', blurb: 'Cleaners, fundis, car wash… you travel to the customer and complete the job with a handover code.', agreement: 'provider-agreement', verb: 'business' },
  mover: { label: 'Mover', emoji: '🚚', blurb: 'Pickup, canter, tuk-tuk or handcart for moving and heavy loads.', agreement: 'rider-agreement', verb: 'vehicle' },
  rider: { label: 'Rider', emoji: '🏍️', blurb: 'Boda, bicycle, tuk-tuk or on foot. Take nearby delivery jobs and earn per trip.', agreement: 'rider-agreement', verb: 'vehicle' },
}
export const isRiderType = (t) => t === 'rider' || t === 'mover'
export const MOVER_MODES = [['pickup', 'Pickup'], ['canter', 'Canter / lorry'], ['tuktuk', 'Tuk-tuk'], ['mkokoteni', 'Handcart (mkokoteni)']]
export const RIDER_MODES = [['boda', 'Boda boda'], ['bicycle', 'Bicycle'], ['tuktuk', 'Tuk-tuk'], ['foot', 'On foot']]
export const LAUNDRY_SERVICES = ['Wash & fold', 'Wash, dry & iron', 'Dry cleaning', 'Ironing only', 'Bedding & curtains', 'Carpets', 'Shoes & bags']
export const DOCS = {
  shop: [['idFront', 'National ID (front)', true], ['idBack', 'National ID (back)'], ['permit', 'Business permit'], ['certificate', 'KRA PIN / other certificate'], ['other', 'Shop front photo']],
  laundry: [['idFront', 'National ID (front)', true], ['idBack', 'National ID (back)'], ['permit', 'Business permit'], ['certificate', 'KRA PIN / other certificate'], ['other', 'Shop front photo']],
  service: [['idFront', 'National ID (front)', true], ['idBack', 'National ID (back)'], ['permit', 'Permit / trade licence'], ['certificate', 'Trade certificate'], ['goodConduct', 'Certificate of good conduct']],
  rider: [['idFront', 'National ID (front)', true], ['idBack', 'National ID (back)'], ['selfie', 'Selfie (clear face photo)', true], ['licence', 'Driving licence'], ['logbook', 'Vehicle logbook / registration'], ['insurance', 'Insurance certificate'], ['goodConduct', 'Certificate of good conduct']],
  mover: [['idFront', 'National ID (front)', true], ['idBack', 'National ID (back)'], ['selfie', 'Selfie (clear face photo)', true], ['licence', 'Driving licence'], ['logbook', 'Vehicle logbook / registration'], ['insurance', 'Insurance certificate']],
}

const localPhone = (p) => (p && /^254\d{9}$/.test(p) ? '0' + p.slice(3) : p || '')
export const emptyForm = (type, user) => ({
  type, businessName: type === 'rider' || type === 'mover' ? user?.name || '' : '', description: '', phone: localPhone(user?.phone), whatsapp: '', email: user?.email || '',
  categories: type === 'laundry' ? ['laundry'] : type === 'mover' ? ['moving'] : [], areaId: '', address: '', landmark: '', lat: null, lng: null, serviceRadiusKm: 10,
  hours: defaultHours(), logoUrl: '', coverUrl: '', gallery: [],
  vehicle: { modes: [], plate: '', makeModel: '', color: '', capacityKg: '', licenceNo: '' },
  documents: { idNumber: '', kraPin: '', permitNo: '', licenceNo: '' }, docs: {},
  details: {}, payout: { phone: localPhone(user?.phone), accountName: user?.name || '' }, starter: [],
  payment: { collectMode: 'platform', methods: [] },
  vehicles: type === 'rider' || type === 'mover' ? [{ mode: '', plate: '', makeModel: '', color: '', licenceNo: '', insuranceExpiry: '', capacityKg: '', photoUrl: '' }] : [],
})

export function fromProvider(p, user) {
  const e = emptyForm(p.type, user)
  const files = {}; (p.documents?.files || []).forEach((d) => { files[d.kind] = d.url })
  const { files: _f, ...nums } = p.documents || {}
  return {
    ...e, type: p.type, businessName: p.businessName || '', description: p.description || '', phone: p.phone || '', whatsapp: p.whatsapp || '', email: p.email || '',
    categories: p.categories || [], areaId: p.areaId || '', address: p.address || '', landmark: p.landmark || '', lat: p.lat, lng: p.lng, serviceRadiusKm: Number(p.serviceRadiusKm) || 10,
    hours: Object.keys(p.hours || {}).length ? p.hours : defaultHours(), logoUrl: p.logoUrl || '', coverUrl: p.coverUrl || '', gallery: p.gallery || [],
    vehicle: { ...e.vehicle, ...(p.vehicle || {}) }, documents: { ...e.documents, ...nums }, docs: files, details: p.details || {},
    payout: { phone: p.payout?.phone || user?.phone || '', accountName: p.payout?.accountName || '' },
    payment: { collectMode: p.payment?.collectMode || 'platform', methods: p.payment?.methods || [], payoutPreferred: p.payment?.payoutPreferred },
    vehicles: (p.vehicles || []).length ? p.vehicles.map((v) => ({ ...v, insuranceExpiry: v.insuranceExpiry || '', capacityKg: v.capacityKg ?? '' }))
      : (p.vehicle?.modes || []).length ? p.vehicle.modes.map((m) => ({ mode: m, plate: p.vehicle.plate || '', makeModel: p.vehicle.makeModel || '', color: p.vehicle.color || '', licenceNo: p.vehicle.licenceNo || '', insuranceExpiry: '', capacityKg: p.vehicle.capacityKg ?? '', photoUrl: '' })) : e.vehicles,
  }
}

const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v != null))
export function toPayload(f, { orig, apply } = {}) {
  const origDocs = orig?.docs || {}
  const docs = Object.entries(f.docs).filter(([k, u]) => u && (apply || origDocs[k] !== u)).map(([kind, url]) => ({ kind, url }))
  const body = {
    businessName: f.businessName.trim(), description: f.description, phone: f.phone || undefined, whatsapp: f.whatsapp || undefined, email: f.email || undefined,
    categories: f.categories, areaId: f.areaId || undefined, address: f.address || undefined, landmark: f.landmark || undefined,
    lat: f.lat ?? undefined, lng: f.lng ?? undefined, serviceRadiusKm: Number(f.serviceRadiusKm) || undefined,
    hours: f.hours, logoUrl: f.logoUrl || undefined, coverUrl: f.coverUrl || undefined, gallery: f.gallery,
    documents: clean(f.documents), docs, details: f.details,
    payout: f.payout.phone ? { method: 'mpesa', phone: f.payout.phone, accountName: f.payout.accountName || undefined } : undefined,
  }
  if (isRiderType(f.type)) body.vehicles = (f.vehicles || []).filter((v) => v.mode).map((v) => clean({ ...v, capacityKg: v.capacityKg === '' ? undefined : Number(v.capacityKg) }))
  else body.payment = { collectMode: f.payment?.collectMode || 'platform', methods: (f.payment?.methods || []).map((m) => clean(m)), payoutPreferred: f.payment?.payoutPreferred }
  return Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined))
}

// ---- completeness ----
export function completeness(f) {
  const rid = isRiderType(f.type)
  const items = [
    ['Name', !!f.businessName], ['Phone', !!f.phone], ['WhatsApp number', !!f.whatsapp], ['M-Pesa payout number', !!f.payout?.phone],
    ['Description', (f.description || '').length > 20], ['National ID number', !!f.documents?.idNumber], ['ID photo uploaded', !!f.docs?.idFront],
  ]
  if (!rid) items.push(['Logo', !!f.logoUrl], ['Cover photo', !!f.coverUrl], ['Area & address', !!(f.areaId && f.address)], ['Map pin', f.lat != null], ['Landmark', !!f.landmark], ['Opening hours', Object.keys(f.hours || {}).length > 0],
    ['Business permit / KRA PIN', !!(f.documents?.permitNo || f.docs?.permit || f.documents?.kraPin)], ['M-Pesa till (optional)', !!f.details?.till])
  else items.push(['Vehicle type', (f.vehicles || []).some((v) => v.mode) || (f.vehicle?.modes || []).length > 0], ['Selfie', !!f.docs?.selfie], ['Profile photo', !!f.logoUrl], ['Number plate', (f.vehicles || []).filter((v) => v.mode).every((v) => !!v.plate || ['foot', 'bicycle', 'mkokoteni'].includes(v.mode))],
    ['Driving licence', !!(f.docs?.licence || f.documents?.licenceNo)], ['Insurance', !!f.docs?.insurance], ['Certificate of good conduct', !!f.docs?.goodConduct], ['Helmet confirmed', !!f.details?.helmet])
  if (f.type === 'laundry') items.push(['Laundry services listed', (f.details?.laundryServices || []).length > 0], ['Turnaround time', !!f.details?.turnaroundHours])
  if (f.type === 'shop') items.push(['Prep time', !!f.details?.prepMinutes])
  if (f.type === 'service') items.push(['Call-out fee / rates', !!(f.details?.callOutFee || f.details?.hourlyRate)])
  const done = items.filter((i) => i[1]).length
  return { pct: Math.round((done / items.length) * 100), items, missing: items.filter((i) => !i[1]).map((i) => i[0]) }
}

export const catsFor = (all, type) => (all || CATEGORIES).filter((c) => (c.providerTypes || c.provider_types || ['shop', 'service', 'laundry']).includes(type))

/* ================= sections ================= */
export function SecBasics({ f, set, err = {} }) {
  const rid = isRiderType(f.type)
  return (
    <div className="stack">
      <TextIn label={rid ? 'Your full name' : f.type === 'service' ? 'Business / trading name' : 'Business name'} req value={f.businessName} onChange={(v) => set({ businessName: v })} error={err.businessName} placeholder={rid ? 'As on your ID' : 'e.g. Maridadi Laundry'} />
      <Area label={rid ? 'About you (optional)' : 'Description'} hint="Tell customers what makes you great. Shown on your public page." value={f.description} onChange={(v) => set({ description: v })} error={err.description} maxLength={1000} />
      <div className="pt-two">
        <TextIn label="Phone" req value={f.phone} onChange={(v) => set({ phone: v })} inputMode="tel" placeholder="07XX XXX XXX" error={err.phone} />
        <TextIn label="WhatsApp (optional)" value={f.whatsapp} onChange={(v) => set({ whatsapp: v })} inputMode="tel" placeholder="07XX XXX XXX" error={err.whatsapp} />
      </div>
      <TextIn label="Email (optional)" type="email" value={f.email} onChange={(v) => set({ email: v })} error={err.email} />
    </div>
  )
}
export function SecMedia({ f, set }) {
  const rid = isRiderType(f.type)
  return (
    <div className="stack">
      <Upload label={rid ? 'Profile photo' : 'Logo'} value={f.logoUrl} onChange={(v) => set({ logoUrl: v })} hint="Square image works best" />
      {!rid && <Upload label="Cover photo" value={f.coverUrl} onChange={(v) => set({ coverUrl: v })} hint="Shown at the top of your page" />}
      {!rid && (
        <div className="field"><label>Gallery (up to 6 photos)</label>
          <div className="pt-gallery">{f.gallery.map((u, i) => <div key={u + i} className="pt-gal"><img src={u} alt="" /><button type="button" className="x" aria-label="Remove photo" onClick={() => set({ gallery: f.gallery.filter((_, j) => j !== i) })}>✕</button></div>)}</div>
          {f.gallery.length < 6 && <Upload compact value="" onChange={(u) => u && set({ gallery: [...f.gallery, u] })} />}
        </div>
      )}
    </div>
  )
}
export function SecLocation({ f, set, areas = [], err = {} }) {
  const area = areas.find((a) => a.id === f.areaId)
  return (
    <div className="stack">
      <Field label="Area" req error={err.areaId}>
        <select value={f.areaId} onChange={(e) => set({ areaId: e.target.value })}><option value="">Choose your area…</option>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
      </Field>
      <TextIn label="Street / building address" req value={f.address} onChange={(v) => set({ address: v })} error={err.address} placeholder="e.g. Kenyatta Ave, Ground floor, Jubilee Building" />
      <TextIn label="Landmark" hint="Helps riders and customers find you" value={f.landmark} onChange={(v) => set({ landmark: v })} placeholder="e.g. Opposite Naivas, next to the petrol station" />
      <Field label="Map pin" req error={err.lat}><PinPicker value={f.lat != null ? { lat: f.lat, lng: f.lng } : null} center={area} onChange={(p) => set(p)} /></Field>
    </div>
  )
}
export const SecHours = ({ f, set }) => <HoursEditor value={f.hours} onChange={(hours) => set({ hours })} />

// Questions that follow from what the business says it does.
function BizQuestions({ f, set }) {
  const d = f.details, x = d.extra || {}
  const put = (k, v) => set({ details: { ...d, extra: { ...x, [k]: v } } })
  const field = (group, [key, label, type, options]) => {
    const k = `${group}.${key}`, v = x[k]
    if (type === 'chips') return <Field key={k} label={label}><Chips options={options} value={v || []} onChange={(n) => put(k, n)} /></Field>
    if (type === 'check') return <label key={k} className="check"><input type="checkbox" checked={!!v} onChange={(e) => put(k, e.target.checked)} /> {label}</label>
    return <TextIn key={k} label={label} type={type} min={type === 'number' ? '0' : undefined} value={v ?? ''} maxLength={200} onChange={(n) => put(k, n)} />
  }
  const groups = f.categories.filter((c) => BIZ_FIELDS[c])
  return (
    <div className="stack">
      {groups.map((c) => { const cat = CATEGORIES.find((y) => y.id === c); return <div key={c} className="stack pt-bizq"><b>{cat?.emoji} {cat?.name}</b>{BIZ_FIELDS[c].map((q) => field(c, q))}</div> })}
      <div className="stack pt-bizq"><b>About your business</b>{GENERAL_FIELDS.map((q) => field('business', q))}</div>
    </div>
  )
}

export function SecDetails(props) {
  return <div className="stack"><DetailsByType {...props} />{['shop', 'service', 'laundry'].includes(props.f.type) && <BizQuestions f={props.f} set={props.set} />}</div>
}
function DetailsByType({ f, set, cats = [], err = {} }) {
  const d = f.details, sd = (p) => set({ details: { ...d, ...p } })
  const n = (k) => (e) => sd({ [k]: e === '' ? '' : Number(e) })
  if (f.type === 'shop') return (
    <div className="stack">
      <Field label="What do you sell?" hint="Pick all that apply" error={err.categories}><Chips options={cats.map((c) => ({ id: c.id, label: `${c.emoji || ''} ${c.name}` }))} value={f.categories} onChange={(v) => set({ categories: v })} /></Field>
      <div className="pt-two">
        <TextIn label="Average prep time (minutes)" type="number" min="0" value={d.prepMinutes} onChange={n('prepMinutes')} placeholder="15" />
        <TextIn label="Minimum order (KES, optional)" type="number" min="0" value={d.minOrder} onChange={n('minOrder')} />
      </div>
      <Field label="Who delivers your orders?">
        <Chips single options={[{ id: 'shughuli', label: 'Shughuli riders' }, { id: 'own', label: 'My own riders' }, { id: 'both', label: 'Both' }]} value={d.riders || 'shughuli'} onChange={(v) => sd({ riders: v })} />
        <small className="muted">With your own riders you hand over directly; Shughuli riders are dispatched automatically when you mark an order ready.</small>
      </Field>
      <label className="check"><input type="checkbox" checked={d.pickupAvailable !== false} onChange={(e) => sd({ pickupAvailable: e.target.checked })} /> Customers may collect from the shop</label>
      <label className="check"><input type="checkbox" checked={!!d.licensed} onChange={(e) => sd({ licensed: e.target.checked })} /> I hold the licences required to sell my goods (e.g. pharmacy/PPB, food hygiene)</label>
    </div>
  )
  if (f.type === 'laundry') return (
    <div className="stack">
      <Field label="Services offered" req><Chips options={LAUNDRY_SERVICES} value={d.laundryServices || []} onChange={(v) => sd({ laundryServices: v })} /></Field>
      <div className="pt-two">
        <TextIn label="Standard turnaround (hours)" type="number" min="1" value={d.turnaroundHours} onChange={n('turnaroundHours')} placeholder="24" />
        <TextIn label="Express turnaround (hours)" type="number" min="1" value={d.expressHours} onChange={n('expressHours')} placeholder="6" />
      </div>
      <div className="pt-two">
        <TextIn label="Wash & fold price per kg (KES)" type="number" min="0" value={d.pricePerKg} onChange={n('pricePerKg')} placeholder="100" />
        <TextIn label="Express surcharge (%)" type="number" min="0" value={d.expressSurchargePct} onChange={n('expressSurchargePct')} placeholder="50" />
      </div>
      <label className="check"><input type="checkbox" checked={d.collectsFromCustomer !== false} onChange={(e) => sd({ collectsFromCustomer: e.target.checked })} /> Shughuli riders collect and return clothes for customers</label>
      <small className="muted">Detailed per-item prices go in your price list.</small>
    </div>
  )
  if (f.type === 'service') return (
    <div className="stack">
      <Field label="Services you offer" req error={err.categories}><Chips options={cats.map((c) => ({ id: c.id, label: `${c.emoji || ''} ${c.name}` }))} value={f.categories} onChange={(v) => set({ categories: v })} /></Field>
      <div className="pt-two">
        <TextIn label="Call-out fee (KES)" type="number" min="0" value={d.callOutFee} onChange={n('callOutFee')} />
        <TextIn label="Hourly rate (KES)" type="number" min="0" value={d.hourlyRate} onChange={n('hourlyRate')} />
      </div>
      <div className="pt-two">
        <TextIn label="Service area radius (km)" type="number" min="1" max="200" value={f.serviceRadiusKm} onChange={(v) => set({ serviceRadiusKm: v })} hint="How far you will travel" />
        <TextIn label="Years of experience" type="number" min="0" value={d.experienceYears} onChange={n('experienceYears')} />
      </div>
      <label className="check"><input type="checkbox" checked={!!d.ownTools} onChange={(e) => sd({ ownTools: e.target.checked })} /> I bring my own tools and supplies</label>
      <Area label="Rates / notes (optional)" rows={2} value={d.rateNote} onChange={(v) => sd({ rateNote: v })} placeholder="e.g. Materials charged separately" />
    </div>
  )
  if (f.type === 'mover') return (
    <div className="stack">
      <div className="pt-two">
        <TextIn label="Base rate (KES)" type="number" min="0" value={d.baseRate} onChange={n('baseRate')} />
        <TextIn label="Rate per km (KES)" type="number" min="0" value={d.ratePerKm} onChange={n('ratePerKm')} />
      </div>
      <TextIn label="Loaders you bring (number)" type="number" min="0" value={d.loaders} onChange={n('loaders')} />
      <label className="check"><input type="checkbox" checked={!!d.longDistance} onChange={(e) => sd({ longDistance: e.target.checked })} /> I accept long-distance moves outside Nakuru</label>
    </div>
  )
  return (
    <div className="stack">
      <TextIn label="Years of experience" type="number" min="0" value={d.experienceYears} onChange={n('experienceYears')} />
      <label className="check"><input type="checkbox" checked={!!d.helmet} onChange={(e) => sd({ helmet: e.target.checked })} /> I carry a clean helmet (and a spare for passengers/parcels where needed)</label>
      <label className="check"><input type="checkbox" checked={!!d.smartphone} onChange={(e) => sd({ smartphone: e.target.checked })} /> I have a smartphone with mobile data</label>
      <label className="check"><input type="checkbox" checked={!!d.deliveryBag} onChange={(e) => sd({ deliveryBag: e.target.checked })} /> I have a delivery bag / box</label>
    </div>
  )
}

export function SecVehicle({ f, set, cfg, err = {} }) {
  const modes = f.type === 'mover' ? MOVER_MODES : RIDER_MODES
  const enabled = (m) => !cfg?.modes || cfg.modes[m]?.enabled !== false
  if (f.vehicles) return <SecVehicles f={f} set={set} err={err} modes={modes.filter(([m]) => enabled(m))} />
  const v = f.vehicle, sv = (p) => set({ vehicle: { ...v, ...p } })
  const motor = v.modes.some((m) => ['boda', 'tuktuk', 'pickup', 'canter'].includes(m))
  return (
    <div className="stack">
      <Field label={f.type === 'mover' ? 'Vehicle types' : 'How do you travel?'} req error={err['vehicle.modes']}>
        <Chips options={modes.filter(([m]) => enabled(m)).map(([id, label]) => ({ id, label }))} value={v.modes} onChange={(m) => sv({ modes: m })} />
      </Field>
      {motor && <div className="pt-two">
        <TextIn label="Number plate" req value={v.plate} onChange={(x) => sv({ plate: x.toUpperCase() })} error={err['vehicle.plate']} placeholder="KMEA 123A" />
        <TextIn label="Driving licence no." req value={v.licenceNo} onChange={(x) => sv({ licenceNo: x })} error={err['vehicle.licenceNo']} />
      </div>}
      <div className="pt-two">
        <TextIn label="Make / model" value={v.makeModel} onChange={(x) => sv({ makeModel: x })} placeholder="Boxer 150" />
        <TextIn label="Colour" value={v.color} onChange={(x) => sv({ color: x })} />
      </div>
      {f.type === 'mover' && <TextIn label="Load capacity (kg)" req type="number" min="1" value={v.capacityKg} onChange={(x) => sv({ capacityKg: x })} error={err['vehicle.capacityKg']} />}
    </div>
  )
}

export function SecDocs({ f, set, err = {} }) {
  const list = DOCS[f.type], d = f.documents, sd = (p) => set({ documents: { ...d, ...p } })
  return (
    <div className="stack">
      <div className="pt-two">
        <TextIn label="National ID number" req value={d.idNumber} onChange={(v) => sd({ idNumber: v })} error={err['documents.idNumber']} inputMode="numeric" />
        {!isRiderType(f.type) ? <TextIn label="Business permit no. (optional)" value={d.permitNo} onChange={(v) => sd({ permitNo: v })} /> : <TextIn label="Driving licence no." value={d.licenceNo} onChange={(v) => sd({ licenceNo: v })} />}
      </div>
      <TextIn label="KRA PIN (optional)" value={d.kraPin} onChange={(v) => sd({ kraPin: v.toUpperCase() })} />
      {err.docs && <small className="err">{err.docs}</small>}
      {list.map(([k, label, must]) => (
        <Upload key={k} kind="doc" label={<>{label}{must && <em className="pt-req"> *</em>}</>} value={f.docs[k]} onChange={(u) => set({ docs: { ...f.docs, [k]: u } })} capture={k === 'selfie' ? 'user' : undefined} />
      ))}
      <small className="muted">Documents are only seen by Shughuli staff for verification.</small>
    </div>
  )
}
export function SecPayout({ f, set, err = {} }) {
  const p = f.payout, sp = (x) => set({ payout: { ...p, ...x } })
  return (
    <div className="stack">
      <TextIn label="M-Pesa payout number" req value={p.phone} onChange={(v) => sp({ phone: v })} error={err['payout.phone']} inputMode="tel" hint="Your earnings are paid to this number" />
      <TextIn label="Registered name on M-Pesa" value={p.accountName} onChange={(v) => sp({ accountName: v })} />
      {!isRiderType(f.type) && <TextIn label="M-Pesa Till / Paybill (optional)" value={f.details.till} onChange={(v) => set({ details: { ...f.details, till: v } })} hint="For direct payments at your shop" />}
    </div>
  )
}

/* ---- starter price list: suggestions from seed menus; owner edits price/names ---- */
export function StarterList({ cats, rows, setRows }) {
  const [open, setOpen] = useState(cats[0])
  const menu = useMemo(() => (MENUS[open] || []), [open])
  const have = (m) => rows.find((r) => r.categoryId === open && r.name === m.name && (r.groupName || '') === (m.group || ''))
  const toggle = (m) => setRows(have(m) ? rows.filter((r) => r !== have(m)) : [...rows, { categoryId: open, groupName: m.group, name: m.name, unit: m.unit, price: m.price }])
  const edit = (m, p) => setRows(rows.map((r) => (r === have(m) ? { ...r, ...p } : r)))
  const allOn = menu.length > 0 && menu.every((m) => have(m))
  const toggleAll = () => setRows(allOn ? rows.filter((r) => r.categoryId !== open) : [...rows.filter((r) => r.categoryId !== open), ...menu.map((m) => ({ categoryId: open, groupName: m.group, name: m.name, unit: m.unit, price: m.price }))])
  const groups = [...new Set(menu.map((m) => m.group))]
  return (
    <div className="stack">
      {cats.length > 1 && <Chips single options={cats.map((c) => ({ id: c, label: CATEGORIES.find((x) => x.id === c)?.name || c }))} value={open} onChange={setOpen} />}
      {!menu.length ? <p className="muted small">No suggestions for this category. Add your own items after you are set up.</p> : (
        <>
          <div className="row between"><small className="muted">Tick what you sell and set your own prices. {rows.length} selected.</small><button type="button" className="linkbtn" onClick={toggleAll}>{allOn ? 'Clear all' : 'Select all'}</button></div>
          {groups.map((g) => (
            <div key={g} className="menu-group"><div className="gh">{g}</div>
              {menu.filter((m) => m.group === g).map((m) => { const r = have(m); return (
                <div key={m.group + m.name} className={'item' + (r ? ' on' : '')}>
                  <input type="checkbox" checked={!!r} onChange={() => toggle(m)} aria-label={m.name} />
                  <div className="grow"><b className="small">{m.name}</b><div className="muted small">{m.unit}</div></div>
                  {r ? <input className="pt-price" type="number" min="0" value={r.price ?? ''} placeholder="ask" onChange={(e) => edit(m, { price: e.target.value === '' ? null : Number(e.target.value) })} aria-label={m.name + ' price'} /> : <span className="muted small">{m.price == null ? 'ask' : money(m.price)}</span>}
                </div>) })}
            </div>
          ))}
        </>
      )}
    </div>
  )
}
