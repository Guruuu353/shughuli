// Pictures survive redeploys: every image/document upload is also stored in Postgres and restored to disk when missing.
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { q, one, exec } from '../db.js'
import { uploadPath } from './upload.js'
import { config } from '../config.js'

const MIME = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.pdf': 'application/pdf' }
const SAFE = /^[a-f0-9]{24}\.(jpg|png|webp|gif|pdf)$/

export async function keepFile(name, mime) {
  if (!SAFE.test(name)) return
  await exec('insert into upload_files(name, mime, data) values ($1,$2,$3) on conflict do nothing', [name, mime, await readFile(uploadPath(name))])
}

// Mounted after express.static, so it only runs for files that are not on disk.
export async function restoreFile(req, res, next) {
  try {
    const name = req.params.name
    if (!SAFE.test(name)) return next()
    const f = await one('select mime, data from upload_files where name = $1', [name])
    if (!f) return res.status(404).end()
    writeFile(uploadPath(name), f.data).catch(() => {})
    res.set({ 'Content-Type': f.mime, 'Cache-Control': 'public, max-age=2592000, immutable' }).send(f.data)
  } catch (e) { next(e) }
}

// Copy whatever is still on disk into the database (runs once per start, in the background).
export async function backfillFiles() {
  const have = new Set((await q('select name from upload_files')).map((r) => r.name))
  for (const name of await readdir(config.uploadDir).catch(() => [])) {
    if (SAFE.test(name) && !have.has(name)) await keepFile(name, MIME[extname(name)]).catch(() => {})
  }
}

// Only our own uploads and the bundled GIF stickers may be attached to chat and comments.
export function chatMediaOk(url) {
  if (/^\/gifs\/[a-z0-9-]+\.gif$/.test(url)) return true
  const base = `${config.publicUrl}/uploads/`
  return url.startsWith(base) && /^[a-f0-9]{24}\.(jpg|png|webp|gif)$/.test(url.slice(base.length))
}
