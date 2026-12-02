import multer from 'multer'
import { mkdirSync } from 'node:fs'
import { extname, join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { config } from '../config.js'

mkdirSync(config.uploadDir, { recursive: true })

export const KINDS = {
  image: { mimes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'], max: 8 * 1024 * 1024 },
  video: { mimes: ['video/mp4', 'video/webm', 'video/quicktime'], max: 40 * 1024 * 1024 },
  doc:   { mimes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'], max: 10 * 1024 * 1024 },
}
const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov', 'application/pdf': '.pdf' }

// multer instance: storage on disk (mount a Railway volume at UPLOAD_DIR; swap for S3/R2 later), random filenames, mime whitelist.
export const upload = multer({
  storage: multer.diskStorage({
    destination: (req, _f, cb) => cb(null, config.uploadDir),
    filename: (_req, file, cb) => cb(null, randomBytes(12).toString('hex') + (EXT[file.mimetype] || extname(file.originalname).toLowerCase().slice(0, 5))),
  }),
  limits: { fileSize: KINDS.video.max, files: 1 },
  fileFilter: (_req, file, cb) => (Object.values(KINDS).some((k) => k.mimes.includes(file.mimetype)) ? cb(null, true) : cb(Object.assign(new Error('That file type is not allowed'), { status: 400, code: 'bad_file' }))),
})
export const uploadUrl = (filename) => `${config.publicUrl}/uploads/${filename}`
export const uploadPath = (filename) => join(config.uploadDir, filename)
