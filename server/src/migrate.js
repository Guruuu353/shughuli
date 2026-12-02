import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { pool } from './db.js'

export async function migrate(log = console.log) {
  await pool.query('create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())')
  const dir = fileURLToPath(new URL('../migrations/', import.meta.url))
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
  const done = new Set((await pool.query('select name from schema_migrations')).rows.map((r) => r.name))
  for (const f of files) {
    if (done.has(f)) continue
    const client = await pool.connect()
    try {
      await client.query('begin')
      await client.query(readFileSync(dir + f, 'utf8'))
      await client.query('insert into schema_migrations(name) values ($1)', [f])
      await client.query('commit')
      log(`migrated ${f}`)
    } catch (e) {
      await client.query('rollback')
      throw new Error(`Migration ${f} failed: ${e.message}`)
    } finally { client.release() }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  migrate().then(() => { console.log('migrations up to date'); return pool.end() }).catch((e) => { console.error(e.message); process.exit(1) })
}
