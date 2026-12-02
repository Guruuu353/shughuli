import { z } from 'zod'
import { parse } from '../errors.js'

const esc = (v) => {
  if (v == null) return ''
  let s = v instanceof Date ? v.toISOString() : typeof v === 'object' ? JSON.stringify(v) : String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s // neutralise spreadsheet formula injection
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}
export function toCsv(rows, columns) {
  const cols = columns || (rows[0] ? Object.keys(rows[0]) : [])
  return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\r\n') + '\r\n'
}
// Send rows as JSON ({items,...extra}) or CSV when ?format=csv.
export function sendRows(req, res, name, rows, extra = {}) {
  if (req.query.format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="${name}-${new Date().toISOString().slice(0, 10)}.csv"`)
    return res.send(toCsv(rows))
  }
  res.json({ items: rows, ...extra })
}

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}([T ][\d:.]+Z?)?$/, 'Use YYYY-MM-DD')
export const rangeQ = z.object({ from: dateStr.optional(), to: dateStr.optional() })
// Returns {from,to} ISO strings; `to` is exclusive (a bare date includes that whole day). Default: last 30 days.
export function range(query) {
  const p = parse(rangeQ, query)
  const to = p.to ? new Date(p.to) : new Date()
  if (p.to && /^\d{4}-\d{2}-\d{2}$/.test(p.to)) to.setUTCDate(to.getUTCDate() + 1)
  const from = p.from ? new Date(p.from) : new Date(to.getTime() - 30 * 86400000)
  return { from: from.toISOString(), to: to.toISOString() }
}
export const pageQ = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(50),
  offset: z.coerce.number().int().min(0).default(0),
})
export const page = (query) => parse(pageQ, query)
export const uuid = z.string().uuid()
export const idParam = (v) => parse(z.object({ id: uuid }), { id: v }).id
export const like = (s) => '%' + String(s).replace(/[\\%_]/g, '\\$&') + '%'
