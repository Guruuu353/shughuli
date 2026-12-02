import pg from 'pg'
import { config } from './config.js'

pg.types.setTypeParser(20, (v) => Number(v))    // bigint -> number
pg.types.setTypeParser(1700, (v) => Number(v))  // numeric -> number

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  ssl: config.dbSsl ? { rejectUnauthorized: false } : undefined,
  max: 10,
})

const camel = (s) => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase())
const camelRow = (r) => (r ? Object.fromEntries(Object.entries(r).map(([k, v]) => [camel(k), v])) : r)

function helpers(runner) {
  const q = async (text, params = []) => (await runner.query(text, params)).rows.map(camelRow)
  const one = async (text, params = []) => (await q(text, params))[0] || null
  const exec = (text, params = []) => runner.query(text, params)
  return { q, one, exec }
}

export const { q, one, exec } = helpers(pool)

// Run fn inside a transaction: tx(async ({ q, one, exec }) => { ... })
export async function tx(fn) {
  const client = await pool.connect()
  try {
    await client.query('begin')
    const out = await fn(helpers(client))
    await client.query('commit')
    return out
  } catch (e) {
    await client.query('rollback').catch(() => {})
    throw e
  } finally {
    client.release()
  }
}

const snake = (s) => s.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase())

// Safe dynamic UPDATE: only keys listed in `allowed` (camelCase) are written; objects/arrays go to json columns as given.
// await update('providers', 'id', id, patch, ['businessName', 'hours'], { json: ['hours'] }) -> updated row | null
export async function update(table, keyCol, keyVal, patch, allowed, { json = [], run = { q, one }, touch = true } = {}) {
  const sets = []
  const vals = []
  for (const k of allowed) {
    if (patch[k] === undefined) continue
    vals.push(json.includes(k) ? JSON.stringify(patch[k]) : patch[k])
    sets.push(`${snake(k)} = $${vals.length}${json.includes(k) ? '::jsonb' : ''}`)
  }
  if (!sets.length) return run.one(`select * from ${table} where ${keyCol} = $1`, [keyVal])
  vals.push(keyVal)
  return run.one(`update ${table} set ${sets.join(', ')}${touch ? ', updated_at = now()' : ''} where ${keyCol} = $${vals.length} returning *`, vals)
}
