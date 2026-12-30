import { Router } from 'express'
import { unlink } from 'node:fs/promises'
import { z } from 'zod'
import { requireAuth } from '../middleware/auth.js'
import { upload, KINDS, uploadUrl } from '../lib/upload.js'
import { keepFile } from '../lib/files.js'
import { wrap, parse, badRequest, AppError } from '../lib/errors.js'

export const mount = '/upload'
const r = Router()

const receive = (req, res) => new Promise((resolve, reject) => {
  upload.single('file')(req, res, (err) => {
    if (!err) return resolve()
    if (err.name === 'MulterError' || err instanceof AppError) return reject(err)
    reject(badRequest(err.message || 'Upload failed'))
  })
})

r.post('/', requireAuth, wrap(async (req, res) => {
  const { kind } = parse(z.object({ kind: z.enum(['image', 'video', 'doc']).default('image') }), req.query)
  await receive(req, res)
  const f = req.file
  if (!f) throw badRequest('Attach a file in the "file" field')
  const spec = KINDS[kind]
  const drop = () => unlink(f.path).catch(() => {})
  if (!spec.mimes.includes(f.mimetype)) { await drop(); throw badRequest(`That file type is not allowed for ${kind} uploads`) }
  if (f.size > spec.max) { await drop(); throw new AppError(413, 'too_large', `Files of this kind can be at most ${Math.round(spec.max / 1048576)} MB`) }
  if (kind !== 'video') await keepFile(f.filename, f.mimetype).catch((e) => console.warn('[files]', e.message))
  res.status(201).json({ url: uploadUrl(f.filename), kind, mime: f.mimetype, size: f.size })
}))

export default r
