// LOCAL DEV sample data. Never run in production (it creates accounts with a well-known password).
//   npm run seed:dev   (needs DATABASE_URL; ADMIN_PHONE/ADMIN_PASSWORD create the admin via seed/run.js)
// Idempotent: users/providers upsert by phone/user_id, everything else uses deterministic ids (md5 of a key) with
// ON CONFLICT, and historical orders (with their events, payments, ledger, reviews) are only written the first time.
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { pool, q, one, exec, tx } from '../src/db.js'
import { hashPassword } from '../src/lib/auth.js'
import { normalizePhone } from '../src/lib/phone.js'
import { quote } from '../src/lib/pricing.js'
import { getSettings } from '../src/settings.js'
import { seed } from './run.js'
import { MENUS } from './menus.js'

export const DEV_PASSWORD = 'Pass#1234'
if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEV_SEED !== 'true') {
  console.error('Refusing to run seed/dev.js with NODE_ENV=production'); process.exit(1)
}

const uid = (key) => { const h = createHash('md5').update(key).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}` }
const pic = (seedKey, w = 800, h = 600) => `https://picsum.photos/seed/${seedKey}/${w}/${h}`
const J = JSON.stringify
const ago = ({ days = 0, hours = 0, mins = 0 }) => new Date(Date.now() - ((days * 24 + hours) * 60 + mins) * 60000)
const addMin = (d, m) => new Date(d.getTime() + m * 60000)
const round5 = (n) => Math.round(n / 5) * 5

function hoursOf(open, close, sun = null) {
  const h = {}
  for (const d of ['mon', 'tue', 'wed', 'thu', 'fri', 'sat']) h[d] = { open, close, closed: false }
  h.sun = sun ? { open: sun[0], close: sun[1], closed: false } : { closed: true }
  return h
}
const allWeek = (open, close) => hoursOf(open, close, [open, close])

// ---------------------------------------------------------------- people
const CUSTOMERS = [
  { key: 'c1', phone: '0711000001', name: 'Wanjiru (customer)', area: 'milimani', lat: -0.2931, lng: 36.0695 },
  { key: 'c2', phone: '0711000002', name: 'Kamau Mwangi', area: 'section58', lat: -0.2835, lng: 36.0565 },
]
const RIDERS = [
  { key: 'r1', phone: '0722000001', name: 'Otieno Odhiambo (rider)', online: true, tier: 'pro', rating: 4.8, ratingCount: 61, jobs: 74, plate: 'KMFB 214X', model: 'Boxer BM150', color: 'Red', lat: -0.3029, lng: 36.0792 },
  { key: 'r2', phone: '0722000002', name: 'Mercy Chebet (rider)', online: false, tier: 'starter', rating: 4.5, ratingCount: 12, jobs: 15, plate: 'KMGT 507B', model: 'TVS HLX 125', color: 'Black', lat: -0.2995, lng: 36.0948 },
]

// ---------------------------------------------------------------- providers (owner phones 0733000001..)
// menu: [menuKey, categoryId, [groups to include | null = all], price multiplier]
const PROVIDERS = [
  { key: 'lau1', phone: '0733000001', owner: 'Grace Wangari', type: 'shop->laundry', name: 'Maridadi Laundry & Dry Cleaners', area: 'milimani', tier: 'pro', rating: 4.7, count: 58, jobs: 112,
    cats: ['laundry'], menu: [['laundry', 'laundry', null, 1]], hours: hoursOf('07:00', '19:30', ['10:00', '16:00']), address: 'Kenyatta Avenue, Milimani', landmark: 'Opposite Milimani Law Courts',
    desc: 'Wash & fold, dry cleaning and ironing with free pickup in Milimani and CBD. Same-day express available.',
    details: { turnaroundHours: { standard: 48, express: 24 }, expressSurchargePct: 25, pickupAndDelivery: true, minimumKg: 3, machines: '4 industrial washers, 3 dryers', services: ['Wash & fold', 'Dry cleaning', 'Ironing', 'Duvets & curtains'] } },
  { key: 'lau2', phone: '0733000002', owner: 'Peter Kiprono', type: 'laundry', name: 'Fresh Press Laundromat', area: 'section58', tier: 'starter', rating: 4.3, count: 21, jobs: 34,
    cats: ['laundry'], menu: [['laundry', 'laundry', ['Wash & fold', 'Ironing only', 'Bedding & curtains'], 0.9]], hours: hoursOf('08:00', '18:00'), address: 'Section 58 shopping centre', landmark: 'Next to the Total petrol station',
    desc: 'Affordable student and family laundry. Wash, dry and fold by the kilo.',
    details: { turnaroundHours: { standard: 48, express: 24 }, expressSurchargePct: 30, pickupAndDelivery: true, minimumKg: 5, machines: '2 washers, 2 dryers', services: ['Wash & fold', 'Ironing', 'Bedding'] } },
  { key: 'lau3', phone: '0733000003', owner: 'Faith Njeri', type: 'laundry', name: 'Rift Valley Suds & Press', area: 'freearea', tier: 'business', rating: 4.9, count: 96, jobs: 240,
    cats: ['laundry'], menu: [['laundry', 'laundry', null, 1.1]], hours: allWeek('06:30', '20:00'), address: 'Free Area, Githima Road', landmark: 'Behind the Free Area market',
    desc: 'Premium dry cleaning for suits, dresses and school uniforms. Eco-friendly detergents, 24h express.',
    details: { turnaroundHours: { standard: 36, express: 12 }, expressSurchargePct: 25, pickupAndDelivery: true, minimumKg: 2, machines: '6 washers, 5 dryers, steam presses', services: ['Dry cleaning', 'Wash & fold', 'Ironing', 'Shoes & bags'] } },
  { key: 'gro1', phone: '0733000004', owner: 'Joseph Maina', type: 'shop', name: 'Nakuru Fresh Supermarket', area: 'cbd', tier: 'business', rating: 4.6, count: 143, jobs: 310,
    cats: ['groceries'], menu: [['groceries', 'groceries', null, 1]], hours: allWeek('07:00', '21:00'), address: 'Moi Road, Nakuru CBD', landmark: 'Near the Nakuru Bus Park',
    desc: 'Your neighbourhood supermarket: staples, fresh produce, dairy and household goods packed within 20 minutes.',
    details: { storeType: 'supermarket', minOrder: 300, substitutions: true, packTimeMin: 20, paymentMethods: ['mpesa', 'cash', 'wallet'], deliveryRadiusKm: 10 } },
  { key: 'gro2', phone: '0733000005', owner: 'Esther Wambui', type: 'shop', name: 'Mama Wambui Fresh Grocers', area: 'london', tier: 'starter', rating: 4.4, count: 33, jobs: 61,
    cats: ['groceries', 'produce'], menu: [['groceries', 'groceries', ['Fresh produce', 'Dairy & eggs', 'Staples'], 0.95], ['produce', 'produce', ['Vegetables', 'Fruit'], 1]], hours: hoursOf('06:30', '20:00', ['08:00', '14:00']), address: 'London Estate, Gioto Road', landmark: 'Opposite the Catholic church',
    desc: 'Farm-fresh vegetables, fruit, eggs and milk straight from Njoro and Subukia farms.',
    details: { storeType: 'grocer', minOrder: 200, substitutions: true, packTimeMin: 15, paymentMethods: ['mpesa', 'cash'], deliveryRadiusKm: 6 } },
  { key: 'hdw1', phone: '0733000006', owner: 'Samuel Kariuki', type: 'shop', name: 'Kariuki Hardware & Paints', area: 'pipeline', tier: 'pro', rating: 4.5, count: 47, jobs: 98,
    cats: ['hardware', 'building'], menu: [['hardware', 'hardware', null, 1], ['building', 'building', ['Cement & binders', 'Blocks & bricks'], 1]], hours: hoursOf('07:30', '18:30', ['08:30', '13:00']), address: 'Pipeline Road', landmark: 'Next to Pipeline stage',
    desc: 'Plumbing, electrical, paint and building supplies for fundis and homeowners. Heavy loads delivered by pickup.',
    details: { storeType: 'hardware', minOrder: 500, heavyDelivery: true, credit: false, paymentMethods: ['mpesa', 'cash'], brands: ['Crown Paints', 'Bamburi Cement'] } },
  { key: 'frm1', phone: '0733000007', owner: 'Dr. Hellen Chepkoech', type: 'shop', name: 'Bahati Agrovet & Seeds', area: 'bahati', tier: 'starter', rating: 4.6, count: 29, jobs: 52,
    cats: ['farminputs'], menu: [['farminputs', 'farminputs', null, 1]], hours: hoursOf('07:30', '18:00', ['09:00', '13:00']), address: 'Bahati Market', landmark: 'Opposite the chief\'s camp',
    desc: 'Certified seed, fertiliser, animal feeds and vet drugs with free farm advice from a trained agronomist.',
    details: { storeType: 'agrovet', vetOnSite: true, stockistLicenceNo: 'AGV/NKU/2024/0153', minOrder: 500, farmDelivery: true, deliveryRadiusKm: 25 } },
  { key: 'gas1', phone: '0733000008', owner: 'Dennis Otieno', type: 'shop', name: 'Lanet Gas & Water Depot', area: 'lanet', tier: 'starter', rating: 4.2, count: 18, jobs: 40,
    cats: ['gaswater'], menu: [['gaswater', 'gaswater', null, 1]], hours: allWeek('06:30', '21:00'), address: 'Lanet Stage, Nairobi-Nakuru Highway', landmark: 'Beside Lanet Total',
    desc: '6kg and 13kg gas refills and swaps, 20L drinking water refills and bowser water. Fast boda delivery.',
    details: { storeType: 'gas-water', cylinderSwap: true, waterSource: 'Treated borehole', deliveryTimeMin: 40, paymentMethods: ['mpesa', 'cash'] } },
  { key: 'phm1', phone: '0733000009', owner: 'Pharm. Alice Njoki', type: 'shop', name: 'Afya Bora Pharmacy', area: 'milimani', tier: 'pro', rating: 4.8, count: 77, jobs: 130,
    cats: ['pharmacy'], menu: [['pharmacy', 'pharmacy', null, 1]], hours: allWeek('08:00', '22:00'), address: 'Milimani Road', landmark: 'Next to Nakuru Level 5 clinic annex',
    desc: 'Licensed pharmacy with a qualified pharmacist on duty. Over-the-counter medicines and prescriptions delivered discreetly.',
    details: { storeType: 'pharmacy', ppbLicenceNo: 'PPB/RET/NKU/2024/0099', superintendent: 'Alice Njoki', prescriptionRequired: true, openLate: true, discreetPackaging: true } },
  { key: 'svc1', phone: '0733000010', owner: 'Lucy Akinyi', type: 'service', name: 'Sparkle & Fix Home Services', area: 'naka', tier: 'pro', rating: 4.7, count: 52, jobs: 88,
    cats: ['cleaning', 'fundi'], menu: [['cleaning', 'cleaning', null, 1], ['fundi', 'fundi', ['Plumbing', 'Electrical'], 1]], hours: hoursOf('07:00', '18:00', ['08:00', '14:00']), address: 'Naka Estate, Kiambu Road', landmark: 'Near Naka Shopping Centre',
    desc: 'Trained cleaning crews and vetted fundis for homes and offices. Fixed prices, agreed before work starts.',
    details: { teamSize: 8, equipment: ['Industrial vacuum', 'Carpet shampooer', 'Steam cleaner'], insured: true, callOutFeeKes: 600, travelRadiusKm: 12, bringsOwnSupplies: true } },
  { key: 'mov1', phone: '0733000011', owner: 'Moses Rotich', type: 'mover', name: 'Nakuru Movers Express', area: 'london', tier: 'starter', rating: 4.5, count: 24, jobs: 41,
    cats: ['moving'], menu: [['moving', 'moving', null, 1]], hours: hoursOf('06:00', '20:00', ['07:00', '17:00']), address: 'London Industrial Area', landmark: 'Behind the weighbridge',
    vehicle: { modes: ['pickup', 'canter'], plate: 'KDG 318M', makeModel: 'Isuzu NPR', color: 'White', capacityKg: 3000, licenceNo: 'DL-NKU-100233' },
    desc: 'House and office moves in Nakuru and to Nairobi, Eldoret and Kisumu. Loaders and packing materials available.',
    details: { loaders: 4, insured: true, trolleys: true, longDistance: true, packingService: true } },
  // pending application (admin approval testing)
  { key: 'pen1', phone: '0733000012', owner: 'Wambui Njeri', type: 'shop', name: 'Kiamunyi Grill & Takeaway', area: 'kiamunyi', tier: 'starter', pending: true,
    cats: ['food'], menu: [], hours: hoursOf('10:00', '22:00', ['12:00', '20:00']), address: 'Kiamunyi, Kabarak Road', landmark: 'Opposite the Kiamunyi shopping centre',
    desc: 'Nyama choma, chips kuku and pilau. Applying to deliver through Shughuli.',
    details: { storeType: 'restaurant', minOrder: 400, paymentMethods: ['mpesa', 'cash'], foodHygieneCertNo: 'FHC/NKU/2026/0412' } },
]

// ---------------------------------------------------------------- helpers
async function upsertUser(hash, u, roles) {
  const phone = normalizePhone(u.phone)
  const row = await one(
    `insert into users(name, phone, password_hash, roles, phone_verified, area_id, terms_version, location_consent, marketing_opt_in, lang)
     values ($1,$2,$3,$4,true,$5,1,$6,true,'en')
     on conflict (phone) do update set name = excluded.name, password_hash = excluded.password_hash, roles = (select array(select distinct unnest(users.roles || excluded.roles))),
       phone_verified = true, area_id = excluded.area_id, location_consent = excluded.location_consent, status = 'active', updated_at = now()
     returning id, phone, name`, [u.name, phone, hash, roles, u.area || null, !!u.consent])
  return row
}

async function main(log = console.log) {
  await seed(log)
  const hash = await hashPassword(DEV_PASSWORD)
  const settings = await getSettings(true)
  const areas = new Map((await q('select id, name, lat, lng from areas')).map((a) => [a.id, a]))
  const place = (a, i) => ({ lat: +(a.lat + ((i % 5) - 2) * 0.0007).toFixed(6), lng: +(a.lng + (((i * 3) % 5) - 2) * 0.0007).toFixed(6) })

  // ---- customers (+ addresses)
  const U = {}
  for (const [i, c] of CUSTOMERS.entries()) {
    const u = await upsertUser(hash, { ...c, consent: true }, ['customer'])
    await exec(`update users set last_lat = $2, last_lng = $3, last_location_at = now() where id = $1`, [u.id, c.lat, c.lng])
    U[c.key] = { ...u, ...c }
    await exec(`insert into addresses(id, user_id, label, area_id, lat, lng, landmark, is_default) values ($1,$2,'Home',$3,$4,$5,$6,true) on conflict (id) do nothing`,
      [uid(`addr:${c.key}:home`), u.id, c.area, c.lat, c.lng, i === 0 ? 'Grey gate, 2nd house after the water tank' : 'Blue apartments, 3rd floor'])
  }
  await exec(`insert into addresses(id, user_id, label, area_id, lat, lng, landmark, is_default) values ($1,$2,'Office','cbd',-0.3035,36.0803,'Kenyatta Avenue, 4th floor',false) on conflict (id) do nothing`,
    [uid('addr:c1:office'), U.c1.id])

  // ---- riders
  const R = {}
  for (const r of RIDERS) {
    const u = await upsertUser(hash, { ...r, area: 'cbd', consent: true }, ['customer', 'rider'])
    await exec(`update users set last_lat = $2, last_lng = $3, last_location_at = now() where id = $1`, [u.id, r.lat, r.lng])
    const p = await one(
      `insert into providers(user_id, type, business_name, phone, whatsapp, categories, area_id, vehicle, documents, payout, status, tier, verified, online, accepting_orders,
         rating_avg, rating_count, jobs_done, last_lat, last_lng, last_ping_at, submitted_at, approved_at)
       values ($1,'rider',$2,$3,$3,'{}','cbd',$4::jsonb,$5::jsonb,$6::jsonb,'approved',$7,true,$8,true,$9,$10,$11,$12,$13, case when $8 then now() - interval '40 seconds' else now() - interval '3 hours' end, now() - interval '30 days', now() - interval '28 days')
       on conflict (user_id) do update set business_name = excluded.business_name, vehicle = excluded.vehicle, tier = excluded.tier, online = excluded.online, status = 'approved',
         rating_avg = excluded.rating_avg, rating_count = excluded.rating_count, jobs_done = excluded.jobs_done, last_lat = excluded.last_lat, last_lng = excluded.last_lng, last_ping_at = excluded.last_ping_at
       returning id`,
      [u.id, r.name.replace(/ \(rider\)/, ''), u.phone, J({ modes: ['boda'], plate: r.plate, makeModel: r.model, color: r.color, capacityKg: 40, licenceNo: `DL-${r.plate.replace(/\W/g, '')}` }),
        J({ idNumber: r.key === 'r1' ? '30000011' : '30000012', files: [] }), J({ method: 'mpesa', phone: u.phone, accountName: r.name }), r.tier, r.online, r.rating, r.ratingCount, r.jobs, r.lat, r.lng])
    R[r.key] = { ...u, providerId: p.id, tier: r.tier }
    // fresh ping on every run so the rider shows on the live map
    await exec(`delete from rider_pings where provider_id = $1 and order_id is null`, [p.id])
    if (r.online) await exec(`insert into rider_pings(provider_id, lat, lng, heading, speed, accuracy, at) values ($1,$2,$3,90,6.5,12, now() - interval '20 seconds')`, [p.id, r.lat, r.lng])
  }

  // ---- provider owners + providers + items
  const P = {}
  for (const [i, def] of PROVIDERS.entries()) {
    const area = areas.get(def.area)
    if (!area) throw new Error(`area ${def.area} missing`)
    const loc = place(area, i)
    const u = await upsertUser(hash, { phone: def.phone, name: def.owner, area: def.area }, ['customer', 'provider'])
    const dbType = def.type === 'shop->laundry' ? 'laundry' : def.type
    const phone = u.phone
    const status = def.pending ? 'pending' : 'approved'
    const docs = { idNumber: `3100${String(i).padStart(4, '0')}`, kraPin: `A00${String(1000 + i)}00Z`, permitNo: `NKU/SBP/2026/${200 + i}`,
      files: def.pending ? [{ kind: 'permit', url: pic(`permit-${def.key}`, 600, 800), status: 'pending', uploadedAt: new Date().toISOString() }, { kind: 'idFront', url: pic(`id-${def.key}`, 600, 400), status: 'pending', uploadedAt: new Date().toISOString() }] : [] }
    const p = await one(
      `insert into providers(user_id, type, business_name, description, phone, whatsapp, categories, area_id, address, landmark, lat, lng, service_radius_km, hours, logo_url, cover_url, gallery,
         vehicle, documents, details, payout, status, tier, verified, online, accepting_orders, rating_avg, rating_count, jobs_done, submitted_at, approved_at)
       values ($1,$2,$3,$4,$5,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16::jsonb,$17::jsonb,$18::jsonb,$19::jsonb,$20::jsonb,$21,$22,$23,$24,true,$25,$26,$27,
         now() - interval '20 days', case when $21 = 'approved' then now() - interval '18 days' else null end)
       on conflict (user_id) do update set type = excluded.type, business_name = excluded.business_name, description = excluded.description, categories = excluded.categories, area_id = excluded.area_id,
         address = excluded.address, landmark = excluded.landmark, lat = excluded.lat, lng = excluded.lng, hours = excluded.hours, logo_url = excluded.logo_url, cover_url = excluded.cover_url,
         gallery = excluded.gallery, vehicle = excluded.vehicle, documents = excluded.documents, details = excluded.details, payout = excluded.payout, status = excluded.status, tier = excluded.tier,
         verified = excluded.verified, online = excluded.online, rating_avg = excluded.rating_avg, rating_count = excluded.rating_count, jobs_done = excluded.jobs_done, updated_at = now()
       returning id`,
      [u.id, dbType, def.name, def.desc, phone, def.cats, def.area, def.address, def.landmark, loc.lat, loc.lng, def.type === 'mover' ? 40 : 10, J(def.hours),
        pic(`${def.key}-logo`, 240, 240), pic(`${def.key}-cover`, 1200, 400), J([1, 2, 3].map((n) => pic(`${def.key}-g${n}`, 900, 600))),
        J(def.vehicle || {}), J(docs), J(def.details), J({ method: 'mpesa', phone, accountName: def.owner }),
        status, def.tier, !def.pending && def.tier !== 'starter', !def.pending, def.rating || 0, def.count || 0, def.jobs || 0])
    P[def.key] = { ...def, id: p.id, userId: u.id, ...loc, tier: def.tier, name: def.name }

    // price list (copied from seed/menus.js shapes; inserted once per item via deterministic ids)
    let sort = 0
    for (const [menuKey, catId, groups, pm] of def.menu) {
      for (const m of MENUS[menuKey]) {
        if (groups && !groups.includes(m.group)) continue
        const price = m.price == null ? null : Math.max(5, round5(m.price * pm))
        await exec(
          `insert into provider_items(id, provider_id, category_id, group_name, name, unit, price, description, image_url, available, featured, sort, sales_count)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,true,$10,$11,$12) on conflict (id) do nothing`,
          [uid(`item:${def.key}:${m.id}`), p.id, catId, m.group, m.name, m.unit, price, null, pic(`${def.key}-${m.id}`, 400, 300), sort % 7 === 0, sort++, (sort * 7 + i * 3) % 40])
      }
    }
    await exec(`update providers set from_price = (select min(price) from provider_items where provider_id = $1 and available and price is not null) where id = $1`, [p.id])
  }

  // ---- stations
  const stations = [
    ['cbd', 'Shughuli Point - Nakuru CBD', 'cbd', 'Kenyatta Avenue, ground floor next to the bus park entrance', -0.3033, 36.0807, 'Mon-Sat 07:00-20:00', ['parcel drop-off', 'parcel pickup', 'laundry drop-off']],
    ['naka', 'Shughuli Point - Naka', 'naka', 'Naka Shopping Centre, shop B4', -0.2745, 36.0645, 'Mon-Sun 08:00-19:00', ['parcel drop-off', 'parcel pickup']],
  ]
  for (const [k, name, area, addr, lat, lng, hrs, svc] of stations) {
    await exec(`insert into stations(id, name, area_id, address, lat, lng, type, hours, services, partner_user_id) values ($1,$2,$3,$4,$5,$6,'hub',$7,$8,$9)
      on conflict (id) do update set name = excluded.name, address = excluded.address, hours = excluded.hours, services = excluded.services`,
      [uid(`station:${k}`), name, area, addr, lat, lng, hrs, svc, null])
  }

  // ---- banners (gradient text banners)
  const banners = [
    ['hero1', 'home_hero', 'Laundry day, sorted.', 'Free pickup and return from trusted laundries across Nakuru.', 'linear-gradient(135deg,#0B6B4B,#064230)', 'Book a pickup', '/order/laundry', 0],
    ['feed1', 'feed', 'Grow your shop with Shughuli', 'Reach thousands of Nakuru customers. Apply to become a partner today.', 'linear-gradient(135deg,#F59E0B,#B45309)', 'Become a partner', '/partner', 0],
  ]
  for (const [k, placement, title, sub, bg, cta, link, sort] of banners) {
    await exec(`insert into banners(id, title, subtitle, bg, cta_label, link_url, placement, sort, status, starts_at) values ($1,$2,$3,$4,$5,$6,$7,$8,'active', now() - interval '1 day')
      on conflict (id) do update set title = excluded.title, subtitle = excluded.subtitle, bg = excluded.bg, cta_label = excluded.cta_label, link_url = excluded.link_url, status = 'active', ends_at = null`,
      [uid(`banner:${k}`), title, sub, bg, cta, link, placement, sort])
    for (let d = 0; d < 14; d++) {
      await exec(`insert into banner_stats(banner_id, day, impressions, clicks) values ($1, current_date - $2::int, $3, $4) on conflict do nothing`,
        [uid(`banner:${k}`), d, 120 + ((d * 37) % 90), 6 + ((d * 5) % 11)])
    }
  }

  // ---- posts, likes, comments, follows
  const posts = [
    ['lau1', 'offer', 'Duvet week! Double duvet wash and dry for just KES 500. Free pickup in Milimani and CBD.', 500, 'laundry', { hours: 3 }, 'o1'],
    ['gro1', 'offer', 'Weekend special: 2kg unga + 1kg sugar + 1L cooking oil bundle for KES 650. While stocks last.', 650, 'groceries', { hours: 7 }, 'o2'],
    ['hdw1', 'tip', 'Tip: wrap 5-6 turns of Teflon tape clockwise on a tap thread before fitting. It stops 90% of drips. Come get yours for KES 40.', null, 'hardware', { hours: 20 }, 't1'],
    ['frm1', 'tip', 'Top-dress your maize with CAN when it is knee-high, just before rain. Apply a bottle-cap per plant and keep it 5cm from the stem.', null, 'farminputs', { days: 1, hours: 2 }, 't2'],
    ['gas1', 'video', 'Watch how we swap your 13kg cylinder safely in under 2 minutes.', null, 'gaswater', { days: 1, hours: 6 }, 'v1', 42],
    ['svc1', 'video', 'Before and after: a 3-bedroom deep clean in Section 58. Book from KES 3,800.', null, 'cleaning', { days: 2 }, 'v2', 58],
    ['phm1', 'tip', 'Fever in children: give fluids, dress lightly and use paracetamol as per the pack dose. See a clinic if it lasts over 48 hours.', null, 'pharmacy', { days: 2, hours: 5 }, 't3'],
    ['mov1', 'update', 'New this month: 4 loaders on every canter move, and free bubble wrap for TVs and fridges.', null, 'moving', { days: 3 }, 'u1'],
    ['lau3', 'update', 'We now iron and fold school uniforms within 24 hours. Term opening special: KES 40 per shirt.', null, 'laundry', { days: 4 }, 'u2'],
    ['gro2', 'offer', 'Fresh sukuma, tomatoes and onions combo box for KES 250, delivered in London and CBD.', 250, 'groceries', { days: 5 }, 'o3'],
  ]
  const postIds = []
  for (const [i, [pk, type, text, price, cat, when, key, dur]] of posts.entries()) {
    const id = uid(`post:${key}`)
    postIds.push(id)
    const media = type === 'video' ? pic(`vid-${key}`, 720, 1280) : type === 'offer' || type === 'update' ? pic(`post-${key}`, 900, 700) : null
    await exec(
      `insert into posts(id, provider_id, type, text, media_url, poster_url, duration_s, category_id, offer_price, expires_at, views_count, shares_count, pinned, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9, case when $3 = 'offer' then now() + interval '7 days' end, $10, $11, $12, $13)
       on conflict (id) do update set expires_at = excluded.expires_at`,
      [id, P[pk].id, type, text, media, type === 'video' ? media : null, dur || null, cat, price, 150 + i * 83, i % 4, i === 0, ago(when)])
  }
  const commentTexts = [
    ['c1', 'Do you also pick up from Section 58?'], ['c2', 'Great price, ordering now.'], ['c1', 'Thanks for the tip!'], ['c2', 'Delivered fast last time. Recommended.'],
    ['c1', 'How long does the cleaning take for a 2 bedroom?'], ['c2', 'Do you have 6kg refills too?'], ['c1', 'Very helpful.'],
  ]
  for (const [i, [ck, text]] of commentTexts.entries()) {
    await exec(`insert into post_comments(id, post_id, user_id, text, created_at) values ($1,$2,$3,$4, now() - ($5 || ' hours')::interval) on conflict (id) do nothing`,
      [uid(`comment:${i}`), postIds[i % postIds.length], U[ck].id, text, String(1 + i * 2)])
  }
  for (const [i, id] of postIds.entries()) {
    for (const ck of ['c1', 'c2']) {
      if ((i + (ck === 'c1' ? 0 : 1)) % 3 === 2) continue
      await exec(`insert into post_likes(post_id, user_id) values ($1,$2) on conflict do nothing`, [id, U[ck].id])
    }
    await exec(
      `update posts set likes_count = $2 + (select count(*) from post_likes where post_id = $1), comments_count = (select count(*) from post_comments where post_id = $1 and status = 'visible') where id = $1`,
      [id, 12 + i * 5])
  }
  for (const pk of ['lau1', 'gro1', 'phm1', 'hdw1']) await exec(`insert into follows(user_id, provider_id) values ($1,$2) on conflict do nothing`, [U.c1.id, P[pk].id])
  for (const pk of ['gro1', 'svc1', 'hdw1']) await exec(`insert into follows(user_id, provider_id) values ($1,$2) on conflict do nothing`, [U.c2.id, P[pk].id])

  // ---- wallet top-ups (once)
  const topup = async (ck, amount, days) => {
    const pid = uid(`pay:topup:${ck}`)
    await tx(async (t) => {
      const at = ago({ days, hours: 1 })
      const ins = await t.one(`insert into payments(id, user_id, purpose, method, amount, status, phone, mpesa_checkout_id, mpesa_receipt, result_code, result_desc, created_at, updated_at)
        values ($1,$2,'wallet_topup','mpesa',$3,'success',$4,$5,$6,0,'The service request is processed successfully.',$7,$7) on conflict (id) do nothing returning id`,
        [pid, U[ck].id, amount, U[ck].phone, `ws_CO_DEV_topup_${ck}`, `DEV${ck.toUpperCase()}TOP01`, at])
      if (ins) await move(t, U[ck].id, amount, { kind: 'topup', paymentId: pid, note: 'M-Pesa DEV top-up', at })
    })
  }
  await topup('c1', 6000, 15)
  await topup('c2', 3500, 14)

  // ---- historical delivered orders
  const addrOf = (ck) => ({ name: ck === 'c1' ? 'Home - Milimani' : 'Home - Section 58', lat: U[ck].lat, lng: U[ck].lng, landmark: ck === 'c1' ? 'Grey gate' : 'Blue apartments', areaId: U[ck].area })
  const ORDERS = [
    { code: 'SHDEV01', days: 12, hour: 10, cat: 'groceries', c: 'c1', p: 'gro1', r: 'r1', pay: 'mpesa', lines: [['Maize flour (unga)', 2], ['Sugar', 1], ['Cooking oil', 1], ['Eggs', 1], ['Fresh milk', 2]], review: [5, 'Everything was fresh and the rider was quick.', 5, 'Very polite and careful with the eggs.'] },
    { code: 'SHDEV02', days: 9, hour: 9, cat: 'laundry', c: 'c1', p: 'lau1', r: 'r2', pay: 'wallet', laundry: true, lines: [['Wash & fold (mixed clothes)', 6], ['Duvet (double)', 1], ['Shirt', 3, 'each']], review: [5, 'Clothes came back spotless and neatly folded.', 4, 'On time, thank you.'] },
    { code: 'SHDEV03', days: 7, hour: 14, cat: 'hardware', c: 'c2', p: 'hdw1', r: 'r1', pay: 'mpesa', lines: [['PVC pipe ½" (3m)', 2], ['PVC elbow ½"', 4], ['Teflon tape', 2], ['Tap (brass)', 1]], review: [4, 'Good prices. One elbow was the wrong size but they swapped it.', 5, 'Arrived within 30 minutes.'] },
    { code: 'SHDEV04', days: 5, hour: 8, cat: 'cleaning', c: 'c2', p: 'svc1', r: null, pay: 'mpesa', service: true, lines: [['2-bedroom clean', 1], ['Mattress cleaning', 2]], review: [5, 'Thorough team, very professional.', null, null] },
    { code: 'SHDEV05', days: 3, hour: 17, cat: 'gaswater', c: 'c1', p: 'gas1', r: 'r2', pay: 'cash', lines: [['Gas refill 13kg', 1], ['Drinking water 20L', 2]], review: [4, 'Quick swap, but I waited a bit for the rider.', 4, 'Friendly.'] },
    { code: 'SHDEV06', days: 1, hour: 11, cat: 'pharmacy', c: 'c2', p: 'phm1', r: 'r1', pay: 'wallet', lines: [['Paracetamol', 2], ['ORS sachets', 4], ['Vitamin C', 1], ['Hand sanitiser', 1]], review: [5, 'Discreet packaging and fast.', 5, 'Great rider.'] },
  ]
  let createdOrders = 0
  for (const o of ORDERS) if (await buildOrder(o)) createdOrders++

  async function buildOrder(o) {
    const prov = P[o.p], cust = U[o.c], rider = o.r ? R[o.r] : null
    const rows = []
    for (const [name, qty, unit] of o.lines) {
      const it = await one(`select id, name, price from provider_items where provider_id = $1 and name = $2 and ($3::text is null or unit = $3) order by sort limit 1`, [prov.id, name, unit || null])
      if (!it) throw new Error(`${o.code}: item "${name}" not found for ${prov.name}`)
      rows.push({ itemId: it.id, name: it.name, qty, price: it.price })
    }
    const itemsTotal = rows.reduce((a, l) => a + l.qty * l.price, 0)
    const provPt = { lat: prov.lat, lng: prov.lng }
    const home = addrOf(o.c)
    const isService = !!o.service, isLaundry = !!o.laundry
    const mode = 'boda'
    const qt = quote({ kind: isService ? 'service' : 'errand', mode, from: isService ? provPt : isLaundry ? home : provPt, to: isService ? home : isLaundry ? provPt : home, provider: provPt, budget: isService || isLaundry ? 0 : itemsTotal, servicePrice: isService || isLaundry ? itemsTotal : 0 }, settings)
    qt.total -= qt.night; qt.night = 0
    const pct = (tier) => Number(settings.commission?.[tier] ?? 15)
    // same split as orderFlow.finishDelivery / laundryReady
    let riderGross = 0, provGross = 0
    if (isService) provGross = qt.servicePrice + qt.delivery
    else { riderGross = qt.delivery; if (isLaundry) provGross = qt.servicePrice; else provGross = qt.budget }
    const riderComm = rider ? Math.round((riderGross * pct(rider.tier)) / 100) : 0
    const provComm = Math.round((provGross * pct(prov.tier)) / 100)
    const riderEarn = rider ? riderGross - riderComm : 0
    const provEarn = provGross - provComm
    const cash = o.pay === 'cash'
    const platform = riderComm + provComm + qt.fee

    const created = new Date(); created.setDate(created.getDate() - o.days); created.setHours(o.hour, 12, 0, 0)
    const t = (m) => addMin(created, m)
    const placeShop = { id: prov.id, name: prov.name, areaId: prov.area, lat: prov.lat, lng: prov.lng, custom: false }
    const provPlace = { name: prov.name, lat: prov.lat, lng: prov.lng, landmark: prov.landmark, areaId: prov.area }
    const pickup = isLaundry ? home : provPlace
    const dropoff = isLaundry ? provPlace : home
    const deliveredAt = isService ? t(150) : t(65)
    const laundryJson = isLaundry ? { speed: 'standard', returnMode: 'auto', returnTo: home, stage: 'ready', readyAt: t(60 * 26).toISOString(), returnOrderId: null } : null

    return tx(async (x) => {
      const ins = await x.one(
        `insert into orders(id, customer_id, category_id, leg, provider_id, rider_id, mode, status, provider_status, shop, pickup, dropoff, lines, extras, items_total, notes, when_day,
           quote, total, pay_method, pay_status, handover_code, laundry, actual_items_total, platform_fee, rider_earning, provider_earning, route_km, cash_collected,
           created_at, updated_at, accepted_at, assigned_at, ready_at, picked_at, enroute_at, delivered_at)
         values ($1,$2,$3,'out',$4,$5,$6,'delivered',$7,$8::jsonb,$9::jsonb,$10::jsonb,$11::jsonb,'[]',$12,$13,'asap',$14::jsonb,$15,$16,'paid',$17,$18::jsonb,$19,$20,$21,$22,$23,$24,
           $25,$26,$27,$28,$29,$30,$31,$32) on conflict (id) do nothing returning id`,
        [o.code, cust.id, o.cat, prov.id, rider?.providerId || null, mode, isService ? 'accepted' : 'ready', J(placeShop), J(pickup), J(dropoff), J(rows), itemsTotal,
          isService ? 'Please bring your own cleaning supplies.' : null, J(qt), qt.total, o.pay, String(1000 + (o.days * 137) % 9000), laundryJson ? J(laundryJson) : null,
          isService || isLaundry ? null : itemsTotal, platform, riderEarn, isLaundry ? provEarn : provEarn, qt.km, cash ? qt.total : 0,
          created, deliveredAt, t(3), rider ? t(25) : null, isService ? null : t(22), rider ? t(35) : null, rider ? t(38) : (isService ? t(100) : null), deliveredAt])
      if (!ins) return false

      const ev = isService
        ? [['placed', 0], ['accepted', 3], ['on_the_way', 100], ['delivered', 150]]
        : [['placed', 0], ['accepted', 3], ['preparing', 8], ['ready', 22], ['assigned', 25], ['picked_up', 35], ['on_the_way', 38], ['delivered', 65]]
      for (const [st, m] of isLaundry ? ev.filter(([s]) => !['preparing', 'ready'].includes(s)) : ev) {
        const actor = st === 'placed' ? cust.id : ['accepted', 'preparing', 'ready'].includes(st) ? prov.userId : (rider || { id: prov.userId }).id
        await x.exec(`insert into order_events(order_id, status, at, actor_id) values ($1,$2,$3,$4)`, [o.code, st, t(m), actor])
      }
      // payment
      const payId = uid(`pay:${o.code}`)
      await x.exec(
        `insert into payments(id, order_id, user_id, purpose, method, amount, status, phone, mpesa_checkout_id, mpesa_receipt, result_code, result_desc, created_at, updated_at)
         values ($1,$2,$3,'order',$4,$5,'success',$6,$7,$8,0,'The service request is processed successfully.',$9,$9) on conflict (id) do nothing`,
        [payId, o.code, cust.id, o.pay, qt.total, o.pay === 'mpesa' ? cust.phone : null, o.pay === 'mpesa' ? `ws_CO_DEV_${o.code}` : null, o.pay === 'mpesa' ? `DEV${o.code}` : null, created])
      // ledger
      if (o.pay === 'wallet') await move(x, cust.id, -qt.total, { kind: 'order_payment', orderId: o.code, paymentId: payId, note: `Order ${o.code}`, at: created })
      if (!cash && rider) {
        if (riderGross) await move(x, rider.id, riderGross, { kind: 'earning', orderId: o.code, note: 'Delivery', at: deliveredAt })
        if (riderComm) await move(x, rider.id, -riderComm, { kind: 'commission', orderId: o.code, note: `${pct(rider.tier)}% platform commission`, at: deliveredAt })
      }
      if (provGross && (!cash || !isService)) {
        await move(x, prov.userId, provGross, { kind: 'earning', orderId: o.code, note: isService ? 'Service' : isLaundry ? 'Laundry service' : 'Goods sold', at: isLaundry ? t(60 * 26) : deliveredAt })
        if (provComm) await move(x, prov.userId, -provComm, { kind: 'commission', orderId: o.code, note: `${pct(prov.tier)}% platform commission`, at: isLaundry ? t(60 * 26) : deliveredAt })
      }
      if (cash && rider) {
        const owed = Math.max(0, qt.total - riderEarn)
        if (owed) await x.exec(`insert into rider_cash(order_id, provider_id, user_id, amount, status, created_at) values ($1,$2,$3,$4,'owing',$5) on conflict (order_id) do nothing`, [o.code, rider.providerId, rider.id, owed, deliveredAt])
      }
      for (const l of rows) await x.exec('update provider_items set sales_count = sales_count + $2 where id = $1', [l.itemId, l.qty])
      // reviews
      const [pr, pc, rr, rc] = o.review
      await x.exec(`insert into reviews(id, order_id, author_id, target_type, provider_id, rating, comment, reply, replied_at, created_at) values ($1,$2,$3,'provider',$4,$5,$6,$7,$8,$9) on conflict do nothing`,
        [uid(`review:${o.code}:p`), o.code, cust.id, prov.id, pr, pc, pr >= 5 ? 'Thank you, we appreciate your order!' : null, pr >= 5 ? addMin(deliveredAt, 300) : null, addMin(deliveredAt, 120)])
      if (rider && rr) await x.exec(`insert into reviews(id, order_id, author_id, target_type, provider_id, rating, comment, created_at) values ($1,$2,$3,'rider',$4,$5,$6,$7) on conflict do nothing`,
        [uid(`review:${o.code}:r`), o.code, cust.id, rider.providerId, rr, rc, addMin(deliveredAt, 125)])
      return true
    })
  }

  // ---- open support ticket + a pending payout request
  await tx(async (x) => {
    const ins = await x.one(`insert into tickets(id, user_id, order_id, subject, status, priority, created_at, updated_at) values ($1,$2,'SHDEV03','One pipe elbow was the wrong size','open','normal', now() - interval '2 days', now() - interval '2 days') on conflict (id) do nothing returning id`,
      [uid('ticket:1'), U.c2.id])
    if (ins) await x.exec(`insert into ticket_messages(id, ticket_id, author_id, is_staff, body, created_at) values ($1,$2,$3,false,$4, now() - interval '2 days')`,
      [uid('ticket:1:m1'), uid('ticket:1'), U.c2.id, 'Hello, the 1/2 inch elbow I received did not fit my pipe. The shop swapped it but I would like a small refund for the delay.'])
  })
  await exec(`insert into payouts(id, user_id, provider_id, amount, method, status, requested_at) values ($1,$2,$3,$4,$5::jsonb,'requested', now() - interval '1 day') on conflict (id) do nothing`,
    [uid('payout:1'), P.gro1.userId, P.gro1.id, 1000, J({ method: 'mpesa', phone: normalizePhone('0733000004') })])

  // ---- consents for any consent-required legal pages
  await exec(`insert into consents(user_id, doc_slug, version) select u.id, p.slug, p.version from users u cross join pages p
    where p.requires_consent and (u.phone like '254711000%' or u.phone like '254722000%' or u.phone like '254733000%')
      and not exists (select 1 from consents c where c.user_id = u.id and c.doc_slug = p.slug and c.version = p.version)`)

  const counts = await one(`select (select count(*) from users) users, (select count(*) from providers where status='approved') approved, (select count(*) from providers where status='pending') pending,
    (select count(*) from orders) orders, (select count(*) from posts) posts, (select count(*) from provider_items) items`)
  log(`dev seed complete (new orders this run: ${createdOrders}): ${JSON.stringify(counts)}`)
  log(`dev password for all sample users: ${DEV_PASSWORD}`)
}

// wallet movement helper (mirrors orderFlow.walletMove, with a back-dated created_at)
async function move(run, userId, amount, { kind, orderId = null, paymentId = null, note = null, at = new Date() }) {
  const u = await run.one('update users set wallet_balance = wallet_balance + $2 where id = $1 returning wallet_balance', [userId, amount])
  await run.exec('insert into ledger(user_id, kind, amount, balance_after, order_id, payment_id, note, created_at) values ($1,$2,$3,$4,$5,$6,$7,$8)', [userId, kind, amount, u.walletBalance, orderId, paymentId, note, at])
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().then(() => pool.end()).catch((e) => { console.error(e); process.exit(1) })
}
