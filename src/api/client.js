// Single place that talks to the backend. VITE_API_URL is empty in dev (Vite proxies /api) and the Railway URL in production.
export const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
const KEY = 'shughuli.token'

export const token = {
  get: () => { try { return localStorage.getItem(KEY) } catch { return null } },
  set: (t) => { try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY) } catch { /* private mode */ } },
}

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error?.message || 'Something went wrong')
    this.status = status
    this.code = body?.error?.code || 'error'
    this.fields = body?.error?.fields || null
  }
}

let onUnauthorized = () => {}
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn }

async function request(method, path, body, opts = {}) {
  const headers = {}
  const t = token.get()
  if (t) headers.Authorization = `Bearer ${t}`
  let payload
  if (body instanceof FormData) payload = body
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body) }
  let res
  try {
    res = await fetch(`${API_URL}/api${path}`, { method, headers, body: payload, signal: opts.signal })
  } catch (e) {
    if (e.name === 'AbortError') throw e
    throw new ApiError(0, { error: { code: 'network', message: 'No connection. Check your internet and try again.' } })
  }
  if (opts.raw) return res
  const ct = res.headers.get('content-type') || ''
  const data = ct.includes('json') ? await res.json().catch(() => null) : await res.text()
  if (!res.ok) {
    if (res.status === 401 && t) onUnauthorized()
    const err = new ApiError(res.status, typeof data === 'object' ? data : null)
    if (err.fields) window.dispatchEvent(new CustomEvent('apifields', { detail: err.fields }))
    throw err
  }
  return data
}

const qs = (params) => {
  const p = new URLSearchParams()
  Object.entries(params || {}).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') p.set(k, v) })
  const s = p.toString()
  return s ? `?${s}` : ''
}

export const api = {
  get: (path, params, opts) => request('GET', path + qs(params), undefined, opts),
  post: (path, body, opts) => request('POST', path, body ?? {}, opts),
  put: (path, body, opts) => request('PUT', path, body ?? {}, opts),
  patch: (path, body, opts) => request('PATCH', path, body ?? {}, opts),
  del: (path, opts) => request('DELETE', path, undefined, opts),
  // multipart upload: api.upload(file, 'image'|'video'|'doc') -> { url }
  upload: (file, kind = 'image') => { const f = new FormData(); f.append('file', file); return request('POST', `/upload?kind=${kind}`, f) },
  // authenticated file download (CSV exports etc.)
  download: async (path, params, filename) => {
    const res = await request('GET', path + qs(params), undefined, { raw: true })
    if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null))
    const url = URL.createObjectURL(await res.blob())
    const a = Object.assign(document.createElement('a'), { href: url, download: filename })
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url)
  },
}
