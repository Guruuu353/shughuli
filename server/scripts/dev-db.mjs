// Local Postgres without installing anything: `npm run db:dev` (data in ./.pgdata, port 54329, user postgres / pw).
// Postgres refuses to run as root; on a root-only machine run it as another user.
import EmbeddedPostgres from 'embedded-postgres'
const dir = process.env.PGDATA_DIR || new URL('../.pgdata', import.meta.url).pathname
const port = Number(process.env.PGPORT || 54329)
const pg = new EmbeddedPostgres({ databaseDir: dir, user: 'postgres', password: 'pw', port, persistent: true })
import { existsSync } from 'node:fs'
if (!existsSync(dir + '/PG_VERSION')) await pg.initialise()
await pg.start()
for (const name of (process.env.PGDBS || 'shughuli').split(',')) { try { await pg.createDatabase(name) } catch { /* exists */ } }
console.log(`Postgres ready: postgresql://postgres:pw@localhost:${port}/${(process.env.PGDBS || 'shughuli').split(',')[0]}`)
const stop = async () => { await pg.stop(); process.exit(0) }
process.on('SIGINT', stop); process.on('SIGTERM', stop)
setInterval(() => {}, 1 << 30)
