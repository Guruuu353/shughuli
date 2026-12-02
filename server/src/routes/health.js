import { Router } from 'express'
import { one } from '../db.js'
import { wrap } from '../lib/errors.js'

const r = Router()
r.get('/', wrap(async (_req, res) => {
  const row = await one('select now() as now')
  res.json({ ok: true, db: !!row, time: row.now })
}))
export const mount = '/health'
export default r
