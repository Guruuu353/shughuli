import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import compression from 'compression'
import rateLimit from 'express-rate-limit'
import http from 'node:http'
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { config } from './config.js'
import { pool } from './db.js'
import { migrate } from './migrate.js'
import { attachUser } from './middleware/auth.js'
import { errorHandler, AppError } from './lib/errors.js'
import { initRealtime } from './realtime/index.js'
import { startScheduler } from './lib/scheduler.js'
import { backfillFiles, restoreFile } from './lib/files.js'

export async function createServer() {
  if (config.autoMigrate) await migrate()

  const app = express()
  app.set('trust proxy', 1)
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }))
  app.use(cors({ origin: config.corsOrigins, credentials: true }))
  app.use(compression())
  app.use(express.json({ limit: '1mb' }))
  app.use('/uploads', express.static(config.uploadDir, { maxAge: '30d', immutable: true }))
  app.get('/uploads/:name', restoreFile)
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: true, legacyHeaders: false }))
  app.use('/api', attachUser)

  // Auto-mount every routes/*.js: `export const mount = '/orders'` (defaults to '/<filename>'); default export = express Router.
  const dir = fileURLToPath(new URL('./routes/', import.meta.url))
  const mounted = []
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.js')).sort()) {
    const m = await import('./routes/' + f)
    const path = m.mount || '/' + f.replace(/\.js$/, '')
    app.use('/api' + path, m.default)
    mounted.push(path)
  }

  app.use('/api', (_req, _res, next) => next(new AppError(404, 'not_found', 'Unknown endpoint')))
  app.use(errorHandler)

  const server = http.createServer(app)
  await initRealtime(server)
  startScheduler()
  backfillFiles().catch((e) => console.warn('[files]', e.message))
  return { app, server, mounted }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { server, mounted } = await createServer()
  server.listen(config.port, () => console.log(`Shughuli API on :${config.port}  routes: ${mounted.join(' ')}`))
  const stop = () => server.close(() => pool.end().then(() => process.exit(0)))
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
}
