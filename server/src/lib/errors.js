export class AppError extends Error {
  constructor(status, code, message, fields) { super(message); this.status = status; this.code = code; this.fields = fields }
}
export const badRequest = (m = 'Bad request', fields) => new AppError(400, 'bad_request', m, fields)
export const unauthorized = (m = 'Please sign in') => new AppError(401, 'unauthorized', m)
export const forbidden = (m = 'You do not have access to this') => new AppError(403, 'forbidden', m)
export const notFound = (m = 'Not found') => new AppError(404, 'not_found', m)
export const conflict = (m = 'Conflict', fields) => new AppError(409, 'conflict', m, fields)
export const invalid = (m = 'Please check the form', fields) => new AppError(422, 'validation', m, fields)

// Wrap async route handlers so rejections reach the error middleware.
export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)

// Parse with a zod schema; throws a 422 with per-field messages.
export function parse(schema, data) {
  const r = schema.safeParse(data ?? {})
  if (r.success) return r.data
  const fields = {}
  for (const i of r.error.issues) fields[i.path.join('.') || '_'] = i.message
  throw invalid('Please check the highlighted fields', fields)
}

export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) return res.status(err.status).json({ error: { code: err.code, message: err.message, fields: err.fields } })
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: { code: 'too_large', message: 'Request too large' } })
  if (err?.name === 'MulterError') return res.status(413).json({ error: { code: 'upload', message: err.message } })
  if (err?.code === 'bad_file') return res.status(400).json({ error: { code: 'bad_file', message: err.message } })
  if (err?.code === '23503') return res.status(422).json({ error: { code: 'validation', message: 'One of the selected options does not exist', fields: err.constraint ? { [String(err.constraint).replace(/^.*?_(\w+)_fkey$/, '$1')]: 'Not a valid choice' } : undefined } })
  if (err?.code === '23505') return res.status(409).json({ error: { code: 'conflict', message: 'That already exists' } })
  console.error('[error]', req.method, req.originalUrl, err)
  res.status(500).json({ error: { code: 'server', message: 'Something went wrong. Please try again.' } })
}
