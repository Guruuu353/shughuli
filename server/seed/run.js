// Idempotent production seed: areas, categories, settings defaults, legal/help pages, first admin.
// Safe to run on every deploy. Contains NO demo providers or customers (see seed/dev.js for local sample data).
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { config } from '../src/config.js'
import { pool, exec, one } from '../src/db.js'
import { migrate } from '../src/migrate.js'
import { hashPassword } from '../src/lib/auth.js'
import { normalizePhone } from '../src/lib/phone.js'
import { AREAS } from './areas.js'
import { CATEGORIES } from './categories.js'
import { FLOWS } from './menus.js'
import { PLACES } from './places.js'

const PROVIDER_TYPES = {
  laundry: ['laundry'], groceries: ['shop'], shopping: ['shop'], building: ['shop'], hardware: ['shop'], farminputs: ['shop'],
  produce: ['shop'], gaswater: ['shop'], pharmacy: ['shop'], food: ['shop'], gifts: ['shop'], fashion: ['shop'], tech: ['shop'],
  fastfood: ['shop'], petrol: ['shop'], butchery: ['shop'], printing: ['shop'], salon: ['service'], mechanic: ['service'],
  cleaning: ['service'], fundi: ['service'], carwash: ['service'], moving: ['mover'],
}

export async function seed(log = console.log) {
  await migrate(log)
  let i = 0
  for (const a of AREAS) {
    await exec(`insert into areas(id,name,zone,lat,lng,sort) values ($1,$2,$3,$4,$5,$6)
      on conflict (id) do update set name=excluded.name, zone=excluded.zone`, [a.id, a.name, a.zone, a.lat, a.lng, i++])
  }
  i = 0
  for (const c of CATEGORIES) {
    await exec(`insert into categories(id,name,name_sw,emoji,kind,flow_type,default_mode,provider_types,sort) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      on conflict (id) do update set name=excluded.name, name_sw=excluded.name_sw, emoji=excluded.emoji, kind=excluded.kind, flow_type=excluded.flow_type, default_mode=excluded.default_mode, provider_types=excluded.provider_types`,
      [c.id, c.name, c.sw, c.emoji, c.kind, FLOWS[c.id].type, c.mode, PROVIDER_TYPES[c.id] || [], i++])
  }
  for (const pl of PLACES) {
    await exec(`insert into places(id,name,kind,area_id,parent_id,lat,lng,approximate) values ($1,$2,$3,$4,$5,$6,$7,$8)
      on conflict (id) do update set name=excluded.name, kind=excluded.kind, area_id=excluded.area_id, parent_id=excluded.parent_id`,
      [pl.id, pl.name, pl.kind, pl.areaId, pl.parentId, pl.lat, pl.lng, pl.approximate])
  }
  // Legal / help pages from seed/pages/*.md. Front-matter: title, kind, consent (true|false). Existing pages are NOT overwritten (admins edit them).
  const dir = fileURLToPath(new URL('./pages/', import.meta.url))
  if (existsSync(dir)) {
    for (const f of readdirSync(dir).filter((f) => f.endsWith('.md'))) {
      const raw = readFileSync(dir + f, 'utf8')
      const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
      const meta = Object.fromEntries((m ? m[1] : '').split('\n').map((l) => l.split(/:\s*/, 2)).filter((p) => p[0]))
      const body = (m ? m[2] : raw).trim()
      await exec(`insert into pages(slug,title,body_md,kind,requires_consent) values ($1,$2,$3,$4,$5) on conflict (slug) do nothing`,
        [f.replace(/\.md$/, ''), meta.title || f.replace(/\.md$/, ''), body, meta.kind || 'legal', meta.consent === 'true'])
    }
  }
  // First admin from env (only created if the phone is not yet registered).
  const phone = normalizePhone(config.admin.phone)
  if (phone && config.admin.password) {
    const exists = await one('select id from users where phone = $1', [phone])
    if (!exists) {
      await exec(`insert into users(name, phone, email, password_hash, roles, phone_verified) values ($1,$2,$3,$4,'{admin,customer}',true)`,
        [config.admin.name, phone, config.admin.email || null, await hashPassword(config.admin.password)])
      log(`created admin ${phone}`)
    }
  } else log('no ADMIN_PHONE / ADMIN_PASSWORD set: skipped admin creation')
  log('seed complete')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  seed().then(() => pool.end()).catch((e) => { console.error(e); process.exit(1) })
}
