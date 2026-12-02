import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { useApi } from '../api/hooks'

/* ---------------- formatters ---------------- */
export const num = (n) => Number(n || 0).toLocaleString('en-KE')
export const kes = (n) => 'KES ' + num(n)
export const kesShort = (n) => { n = Number(n || 0); return Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : Math.abs(n) >= 1e3 ? (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + 'k' : String(n) }
export const dt = (v) => (v ? new Date(v).toLocaleString('en-KE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-')
export const dtl = (v) => (v ? new Date(v).toLocaleString('en-KE', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '-')
export const dd = (v) => (v ? new Date(v).toLocaleDateString('en-KE', { day: '2-digit', month: 'short', year: 'numeric' }) : '-')
export const ago = (v) => {
  if (!v) return '-'
  const s = Math.max(0, (Date.now() - new Date(v).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return Math.floor(s / 60) + ' min ago'
  if (s < 86400) return Math.floor(s / 3600) + ' h ago'
  return Math.floor(s / 86400) + ' d ago'
}
export const human = (s) => String(s ?? '').replace(/[_-]/g, ' ').replace(/^./, (c) => c.toUpperCase())
export const isoDay = (d) => { const x = new Date(d); return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }
export const daysAgo = (n) => isoDay(Date.now() - n * 86400000)
export const initials = (s) => String(s || '?').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
export const errText = (e) => {
  let m = e?.message || 'Something went wrong'
  if (e?.fields && typeof e.fields === 'object') { const f = Object.entries(e.fields).map(([k, v]) => `${k}: ${v}`).join('; '); if (f) m += ' (' + f + ')' }
  return m
}
export const lsGet = (k, d) => { try { return localStorage.getItem(k) ?? d } catch { return d } }
export const lsSet = (k, v) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }

/* ---------------- toasts + confirm ---------------- */
const ToastCtx = createContext(null)
const ConfirmCtx = createContext(null)
export const useToast = () => useContext(ToastCtx)
export const useConfirm = () => useContext(ConfirmCtx)

export function UiProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const id = useRef(0)
  const push = useCallback((kind, msg) => {
    const k = ++id.current
    setToasts((t) => [...t.slice(-3), { k, kind, msg }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.k !== k)), kind === 'err' ? 7000 : 3800)
  }, [])
  const toast = useMemo(() => ({ ok: (m) => push('ok', m), info: (m) => push('info', m), err: (e) => push('err', typeof e === 'string' ? e : errText(e)) }), [push])

  const [dlg, setDlg] = useState(null)
  const ask = useCallback((opts) => new Promise((resolve) => setDlg({ opts, resolve })), [])
  return (
    <ToastCtx.Provider value={toast}>
      <ConfirmCtx.Provider value={ask}>
        {children}
        <div className="a-toasts" role="status" aria-live="polite">
          {toasts.map((t) => <div key={t.k} className={'a-toast ' + t.kind}><span>{t.kind === 'err' ? '⚠️' : t.kind === 'ok' ? '✅' : 'ℹ️'}</span><span>{t.msg}</span></div>)}
        </div>
        {dlg && <ConfirmDialog {...dlg} onDone={(v) => { dlg.resolve(v); setDlg(null) }} />}
      </ConfirmCtx.Provider>
    </ToastCtx.Provider>
  )
}

function ConfirmDialog({ opts, onDone }) {
  const [reason, setReason] = useState(opts.defaultReason || '')
  const [extra, setExtra] = useState(opts.extra?.value ?? '')
  const need = opts.reason?.required ? (opts.reason.min || 3) : 0
  const bad = need && reason.trim().length < need
  const badExtra = opts.extra?.required && !String(extra).trim()
  return (
    <Modal title={opts.title || 'Are you sure?'} onClose={() => onDone(null)} footer={<>
      <button className="a-btn sec" onClick={() => onDone(null)}>{opts.cancelLabel || 'Cancel'}</button>
      <button className={'a-btn ' + (opts.danger ? 'danger' : '')} disabled={!!bad || !!badExtra} onClick={() => onDone({ reason: reason.trim(), extra: String(extra).trim() })}>{opts.confirmLabel || 'Confirm'}</button>
    </>}>
      {opts.message && <p>{opts.message}</p>}
      {opts.extra && <Field label={opts.extra.label} hint={opts.extra.hint}><input autoFocus value={extra} onChange={(e) => setExtra(e.target.value)} placeholder={opts.extra.placeholder} /></Field>}
      {opts.reason && <Field label={opts.reason.label || 'Reason'} hint={need ? `Required (min ${need} characters)` : 'Optional'}><textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder={opts.reason.placeholder} autoFocus={!opts.extra} /></Field>}
    </Modal>
  )
}

// act(() => api.post(...), 'Saved') -> result | false (error toasted)
export function useAct() {
  const toast = useToast()
  return useCallback(async (fn, okMsg) => {
    try { const r = await fn(); if (okMsg) toast.ok(okMsg); return r ?? true } catch (e) { toast.err(e); return false }
  }, [toast])
}

export const BadgeCtx = createContext({ stats: null, reload: () => {} })
export const useBadges = () => useContext(BadgeCtx)

/* ---------------- crumbs context (detail label) ---------------- */
export const CrumbCtx = createContext({ label: null, set: () => {} })
export function useCrumb(label) {
  const { set } = useContext(CrumbCtx)
  useEffect(() => { set(label || null); return () => set(null) }, [label]) // eslint-disable-line react-hooks/exhaustive-deps
}
// ?id=... deep-linkable drawer state
export function useDrawerParam(key = 'id') {
  const [sp, setSp] = useSearchParams()
  const val = sp.get(key)
  const set = useCallback((v) => setSp((p) => { const n = new URLSearchParams(p); v ? n.set(key, v) : n.delete(key); return n }, { replace: false }), [setSp, key])
  return [val, set]
}

/* ---------------- primitives ---------------- */
export function Modal({ title, onClose, children, footer, wide }) {
  useEffect(() => { const f = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f) }, [onClose])
  return (
    <div className="a-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={'a-modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title}>
        <header><h2>{title}</h2><button className="a-x" onClick={onClose} aria-label="Close">✕</button></header>
        <div className="mb">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  )
}
export function Drawer({ title, sub, onClose, children, actions }) {
  useEffect(() => { const f = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f) }, [onClose])
  return (
    <div className="a-overlay a-ovl-r" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="a-drawer" role="dialog" aria-modal="true" aria-label={title}>
        <header><div className="a-grow"><h2 className="a-ellip">{title}</h2>{sub && <div className="mut sm">{sub}</div>}</div>{actions}<button className="a-x" onClick={onClose} aria-label="Close">✕</button></header>
        <div className="db">{children}</div>
      </aside>
    </div>
  )
}
export const Card = ({ title, actions, children, pad = true, className = '' }) => (
  <section className={'a-card ' + className}>
    {(title || actions) && <header><h2>{title}</h2><div className="a-row">{actions}</div></header>}
    {pad ? <div className="body">{children}</div> : children}
  </section>
)
export const Tabs = ({ tabs, value, onChange }) => (
  <div className="a-tabs" role="tablist">
    {tabs.map((t) => <button key={t.id} role="tab" aria-selected={value === t.id} className={value === t.id ? 'on' : ''} onClick={() => onChange(t.id)}>{t.label}{t.count != null && <span className="n">{t.count}</span>}</button>)}
  </div>
)
export const Seg = ({ options, value, onChange }) => (
  <div className="a-seg">{options.map(([v, l]) => <button key={v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}</div>
)
export function StatCard({ label, value, sub, tone, to, icon }) {
  const inner = <><div className="lbl"><span>{label}</span>{icon && <span aria-hidden>{icon}</span>}</div><div className="val">{value}</div>{sub && <div className="sub">{sub}</div>}</>
  const cls = 'a-card a-stat' + (tone ? ' tone-' + tone : '')
  return to ? <Link to={to} className={cls}>{inner}</Link> : <div className={cls}>{inner}</div>
}
const TONES = {
  green: ['active', 'approved', 'delivered', 'paid', 'success', 'resolved', 'visible', 'live', 'actioned', 'verified', 'online', 'settled', 'yes', 'published'],
  red: ['suspended', 'rejected', 'failed', 'cancelled', 'removed', 'deleted', 'hidden', 'ended', 'high', 'owing', 'blocked'],
  amber: ['pending', 'requested', 'open', 'pending_payment', 'draft', 'paused', 'initiated', 'cod', 'preparing', 'normal'],
  blue: ['placed', 'accepted', 'ready', 'assigned', 'picked_up', 'on_the_way', 'picking', 'enroute', 'refunded', 'dismissed'],
}
export const Badge = ({ tone, children }) => <span className={'a-badge ' + (tone || '')}>{children}</span>
export const Status = ({ s }) => { const k = String(s ?? ''); const tone = Object.keys(TONES).find((t) => TONES[t].includes(k)); return <Badge tone={tone}>{human(k) || '-'}</Badge> }
export function Field({ label, hint, error, children, className = '' }) {
  return <div className={'a-field ' + (error ? 'bad ' : '') + className}>{label && <label>{label}</label>}{children}{error ? <span className="er">{error}</span> : hint && <span className="hint">{hint}</span>}</div>
}
export const Switch = ({ on, onChange, label, disabled }) => <button type="button" role="switch" aria-checked={!!on} aria-label={label} disabled={disabled} className={'a-switch' + (on ? ' on' : '')} onClick={() => onChange(!on)}><i /></button>
export const Spinner = () => <div className="a-spin" role="progressbar" aria-label="Loading" />
export const Loading = ({ text = 'Loading…' }) => <div className="a-state"><Spinner /><span>{text}</span></div>
export const Empty = ({ icon = '📭', title = 'Nothing here yet', children }) => <div className="a-state"><div className="em">{icon}</div><b>{title}</b>{children && <div className="sm">{children}</div>}</div>
export const ErrorBox = ({ error, onRetry }) => <div className="a-state"><div className="a-errbox" role="alert">⚠️ {errText(error)}</div>{onRetry && <button className="a-btn sec sm" onClick={onRetry}>Try again</button>}</div>
export const KV = ({ items }) => <dl className="a-kv">{items.filter(Boolean).map(([k, v]) => <React.Fragment key={k}><dt>{k}</dt><dd>{v == null || v === '' ? <span className="mut">-</span> : v}</dd></React.Fragment>)}</dl>
export const Page = ({ title, sub, actions, children }) => <><div className="a-head"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div><div className="a-row a-wrap">{actions}</div></div>{children}</>
// Fetches a resource and renders loading/error; children(data, reload)
export function Fetch({ path, params, deps, children, skip }) {
  const r = useApi(path, params, { deps, skip })
  if (r.loading && !r.data) return <Loading />
  if (r.error && !r.data) return <ErrorBox error={r.error} onRetry={r.reload} />
  if (!r.data) return null
  return children(r.data, r.reload, r)
}
export const Img = ({ src, alt = '', ...p }) => (src ? <img src={src} alt={alt} loading="lazy" {...p} /> : null)

/* ---------------- tables ---------------- */
function Pager({ total, offset, limit, onPage }) {
  const page = Math.floor(offset / limit) + 1, pages = Math.max(1, Math.ceil(total / limit))
  return (
    <div className="a-pager">
      <span className="mut sm">{total ? `${offset + 1}-${Math.min(total, offset + limit)} of ${num(total)}` : '0 results'}</span>
      <div className="a-row"><button className="a-btn sec sm" disabled={page <= 1} onClick={() => onPage(page - 2)}>← Prev</button><span className="sm">Page {page} / {pages}</span><button className="a-btn sec sm" disabled={page >= pages} onClick={() => onPage(page)}>Next →</button></div>
    </div>
  )
}
function sortRows(rows, columns, sort) {
  if (!sort) return rows
  const col = columns.find((c) => c.key === sort.key)
  if (!col) return rows
  const get = typeof col.sort === 'function' ? col.sort : (r) => r[col.key]
  return [...rows].sort((a, b) => { const x = get(a), y = get(b); const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), undefined, { numeric: true }); return sort.dir === 'asc' ? c : -c })
}
function TableView({ columns, rows, sort, onSort, onRow, rowKey = 'id', rowClass }) {
  return (
    <div className="a-twrap">
      <table className="a-table">
        <thead><tr>{columns.map((c) => (
          <th key={c.key} className={(c.sort ? 'sortable ' : '') + (c.align === 'r' ? 'r' : '')} aria-sort={sort?.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
            onClick={c.sort ? () => onSort({ key: c.key, dir: sort?.key === c.key && sort.dir === 'asc' ? 'desc' : 'asc' }) : undefined}>
            {c.label}{sort?.key === c.key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
          </th>))}</tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={r[rowKey] ?? i} className={(onRow ? 'click ' : '') + (rowClass?.(r) || '')} onClick={onRow ? () => onRow(r) : undefined} tabIndex={onRow ? 0 : undefined} onKeyDown={onRow ? (e) => e.key === 'Enter' && onRow(r) : undefined}>
            {columns.map((c) => <td key={c.key} className={(c.align === 'r' ? 'r ' : '') + (c.className || '')}>{c.render ? c.render(r) : r[c.key] ?? '-'}</td>)}
          </tr>))}</tbody>
      </table>
    </div>
  )
}
const FilterEl = ({ f, value, onChange }) => f.type === 'date'
  ? <label className="a-row sm mut" style={{ gap: 4 }}>{f.label}<input type="date" value={value || ''} onChange={(e) => onChange(e.target.value)} aria-label={f.label} /></label>
  : <select value={value || ''} onChange={(e) => onChange(e.target.value)} aria-label={f.label}><option value="">{f.label}: all</option>{f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>

// Server-side table: search (?q), filters, limit/offset pagination, CSV via ?format=csv. Sorting applies to the loaded page.
export function ApiTable({ path, params, columns, filters = [], csv, onRow, refreshKey, rowKey, pageSize = 25, noSearch, searchPlaceholder = 'Search…', actions, itemsKey = 'items', initialFilters, emptyText, emptyIcon, rowClass, onLoaded, below }) {
  const toast = useToast()
  const [q, setQ] = useState(''), [qi, setQi] = useState('')
  const [fv, setFv] = useState(initialFilters || {})
  const [offset, setOffset] = useState(0)
  const [sort, setSort] = useState(null)
  useEffect(() => { const t = setTimeout(() => { setQ(qi.trim()); setOffset(0) }, 300); return () => clearTimeout(t) }, [qi])
  const p = { ...params, ...fv, q: q || undefined, limit: pageSize, offset }
  const r = useApi(path, p, { deps: [refreshKey] })
  useEffect(() => { if (r.data && onLoaded) onLoaded(r.data) }, [r.data]) // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => sortRows(r.data?.[itemsKey] || [], columns, sort), [r.data, sort, columns, itemsKey])
  const [busy, setBusy] = useState(false)
  const exportCsv = async () => {
    setBusy(true)
    try { await api.download(path, { ...params, ...fv, q: q || undefined, format: 'csv', limit: 500, offset: 0 }, `${typeof csv === 'string' ? csv : path.split('/').pop()}-${isoDay(Date.now())}.csv`); toast.ok('CSV downloaded (max 500 rows)') } catch (e) { toast.err(e) } finally { setBusy(false) }
  }
  return (
    <div className="a-card">
      <div className="a-tbar">
        {!noSearch && <div className="a-search"><span className="ic" aria-hidden>🔎</span><input type="search" value={qi} onChange={(e) => setQi(e.target.value)} placeholder={searchPlaceholder} aria-label="Search" /></div>}
        {filters.map((f) => <FilterEl key={f.key} f={f} value={fv[f.key]} onChange={(v) => { setFv((s) => ({ ...s, [f.key]: v || undefined })); setOffset(0) }} />)}
        <div className="a-row" style={{ marginLeft: 'auto' }}>{actions}{csv && <button className="a-btn sec sm" onClick={exportCsv} disabled={busy}>⬇ CSV</button>}<button className="a-btn sec sm" onClick={r.reload} aria-label="Refresh">↻</button></div>
      </div>
      {r.loading && r.data && <div className="a-loading-bar" />}
      {r.loading && !r.data ? <Loading /> : r.error && !r.data ? <ErrorBox error={r.error} onRetry={r.reload} />
        : !rows.length ? <Empty icon={emptyIcon} title={emptyText || 'No results'}>{(q || Object.values(fv).some(Boolean)) ? 'Try clearing the search or filters.' : null}</Empty>
          : <TableView columns={columns} rows={rows} sort={sort} onSort={setSort} onRow={onRow} rowKey={rowKey} rowClass={rowClass} />}
      {r.error && r.data && <div className="a-errbox" style={{ margin: 12 }}>{errText(r.error)}</div>}
      {r.data && <Pager total={r.data.total ?? rows.length} offset={offset} limit={pageSize} onPage={(pg) => setOffset(pg * pageSize)} />}
      {below}
    </div>
  )
}

// In-memory table: client search, sort, pagination and a generated CSV (for endpoints that return full lists)
export function LocalTable({ columns, rows, pageSize = 15, csvName, searchKeys, onRow, emptyText, actions, loading, error, onRetry }) {
  const [q, setQ] = useState(''), [page, setPage] = useState(0), [sort, setSort] = useState(null)
  const filtered = useMemo(() => { const s = q.trim().toLowerCase(); return s ? rows.filter((r) => (searchKeys || columns.map((c) => c.key)).some((k) => String(r[k] ?? '').toLowerCase().includes(s))) : rows }, [rows, q, searchKeys, columns])
  const sorted = useMemo(() => sortRows(filtered, columns, sort), [filtered, columns, sort])
  useEffect(() => setPage(0), [q, rows])
  const view = sorted.slice(page * pageSize, page * pageSize + pageSize)
  const exportCsv = () => downloadCsv(`${csvName}-${isoDay(Date.now())}.csv`, columns.filter((c) => !c.noCsv), sorted)
  return (
    <div className="a-card">
      <div className="a-tbar">
        <div className="a-search"><span className="ic" aria-hidden>🔎</span><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter rows…" aria-label="Filter rows" /></div>
        <div className="a-row" style={{ marginLeft: 'auto' }}>{actions}{csvName && <button className="a-btn sec sm" onClick={exportCsv} disabled={!sorted.length}>⬇ CSV</button>}</div>
      </div>
      {loading ? <Loading /> : error ? <ErrorBox error={error} onRetry={onRetry} /> : !view.length ? <Empty title={emptyText || 'No rows'} /> : <TableView columns={columns} rows={view} sort={sort} onSort={setSort} onRow={onRow} />}
      {!loading && !error && <Pager total={sorted.length} offset={page * pageSize} limit={pageSize} onPage={setPage} />}
    </div>
  )
}
export function downloadCsv(name, columns, rows) {
  const esc = (v) => { let s = v == null ? '' : String(v); if (/^[=+\-@]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s }
  const body = [columns.map((c) => esc(c.label)).join(','), ...rows.map((r) => columns.map((c) => esc(c.csv ? c.csv(r) : r[c.key])).join(','))].join('\r\n')
  const url = URL.createObjectURL(new Blob([body], { type: 'text/csv' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name }); document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url)
}

/* ---------------- charts (inline SVG) ---------------- */
const COL = (i) => `var(--c${(i % 8) + 1})`
const niceMax = (m) => { if (m <= 0) return 1; const p = 10 ** Math.floor(Math.log10(m)); const n = m / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p }
export function Legend({ items }) { return <div className="a-legend">{items.map((s, i) => <span key={s.name}><i style={{ background: COL(s.ci ?? i) }} />{s.name}</span>)}</div> }

// labels: x labels; series: [{name, values, fmt?}]
export function LineChart({ labels, series, height = 220, fmt = num, label = 'Line chart' }) {
  const W = 640, H = height, m = { l: 44, r: 12, t: 12, b: 26 }
  const [hi, setHi] = useState(null)
  const max = niceMax(Math.max(1, ...series.flatMap((s) => s.values)))
  const n = labels.length, x = (i) => m.l + (n <= 1 ? (W - m.l - m.r) / 2 : (i * (W - m.l - m.r)) / (n - 1)), y = (v) => m.t + (H - m.t - m.b) * (1 - v / max)
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max)
  const step = Math.ceil(n / 8)
  return (
    <div style={{ position: 'relative' }}>
      <svg className="a-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label + ': ' + series.map((s) => s.name).join(', ') + ` over ${n} points`} style={{ width: '100%', height: 'auto', display: 'block' }}
        onMouseLeave={() => setHi(null)} onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W; setHi(Math.max(0, Math.min(n - 1, Math.round(((px - m.l) / (W - m.l - m.r)) * (n - 1))))) }}>
        {ticks.map((t, i) => <g key={i}><line className="grid" x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} /><text x={m.l - 6} y={y(t) + 4} textAnchor="end">{kesShort(t).replace('k', 'k')}</text></g>)}
        {labels.map((l, i) => i % step === 0 && <text key={i} x={x(i)} y={H - 8} textAnchor="middle">{l}</text>)}
        {series.map((s, si) => {
          const pts = s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')
          return <g key={s.name}>
            {si === 0 && n > 1 && <polygon points={`${x(0)},${y(0)} ${pts} ${x(n - 1)},${y(0)}`} style={{ fill: COL(si), opacity: 0.1 }} />}
            <polyline points={pts} fill="none" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" style={{ stroke: COL(si) }} />
            {s.values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={hi === i ? 5 : n < 20 ? 3 : 0} style={{ fill: COL(si) }} />)}
          </g>
        })}
        {hi != null && <line x1={x(hi)} x2={x(hi)} y1={m.t} y2={H - m.b} style={{ stroke: 'var(--mut)', strokeDasharray: '3 3' }} />}
      </svg>
      {hi != null && <div className="a-card" style={{ position: 'absolute', top: 4, left: `min(${(x(hi) / W) * 100}%, 75%)`, padding: '6px 10px', fontSize: 12, pointerEvents: 'none', boxShadow: '0 6px 20px rgba(0,0,0,.2)' }}><b>{labels[hi]}</b>{series.map((s, i) => <div key={s.name}><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: COL(i), marginRight: 6 }} />{s.name}: {(s.fmt || fmt)(s.values[hi])}</div>)}</div>}
      <table className="sr"><caption>{label}</caption><thead><tr><th>Label</th>{series.map((s) => <th key={s.name}>{s.name}</th>)}</tr></thead><tbody>{labels.map((l, i) => <tr key={i}><td>{l}</td>{series.map((s) => <td key={s.name}>{s.values[i]}</td>)}</tr>)}</tbody></table>
    </div>
  )
}
export function BarChart({ labels, series, height = 220, fmt = num, label = 'Bar chart' }) {
  const W = 640, H = height, m = { l: 44, r: 12, t: 12, b: 26 }
  const [hi, setHi] = useState(null)
  const max = niceMax(Math.max(1, ...series.flatMap((s) => s.values)))
  const n = labels.length, bw = (W - m.l - m.r) / Math.max(n, 1), gw = Math.min(bw * 0.72, 56), sw = gw / series.length
  const y = (v) => m.t + (H - m.t - m.b) * (1 - v / max)
  const step = Math.ceil(n / 10)
  return (
    <div>
      <svg className="a-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label + ': ' + series.map((s) => s.name).join(', ')} style={{ width: '100%', height: 'auto', display: 'block' }} onMouseLeave={() => setHi(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map((t, i) => <g key={i}><line className="grid" x1={m.l} x2={W - m.r} y1={y(t * max)} y2={y(t * max)} /><text x={m.l - 6} y={y(t * max) + 4} textAnchor="end">{kesShort(t * max)}</text></g>)}
        {labels.map((l, i) => {
          const cx = m.l + bw * i + bw / 2
          return <g key={i} onMouseEnter={() => setHi(i)}>
            <rect x={cx - bw / 2} y={m.t} width={bw} height={H - m.t - m.b} fill="transparent" />
            {series.map((s, si) => <rect key={si} x={cx - gw / 2 + si * sw} y={y(s.values[i])} width={Math.max(sw - 2, 2)} height={Math.max(0, H - m.b - y(s.values[i]))} rx="3" style={{ fill: COL(si), opacity: hi == null || hi === i ? 1 : 0.55 }}><title>{`${l} · ${s.name}: ${(s.fmt || fmt)(s.values[i])}`}</title></rect>)}
            {i % step === 0 && <text x={cx} y={H - 8} textAnchor="middle">{l}</text>}
          </g>
        })}
      </svg>
      <table className="sr"><caption>{label}</caption><thead><tr><th>Label</th>{series.map((s) => <th key={s.name}>{s.name}</th>)}</tr></thead><tbody>{labels.map((l, i) => <tr key={i}><td>{l}</td>{series.map((s) => <td key={s.name}>{s.values[i]}</td>)}</tr>)}</tbody></table>
    </div>
  )
}
export function Donut({ items, fmt = num, size = 180, center, label = 'Donut chart' }) {
  const tot = items.reduce((a, b) => a + b.value, 0), R = 70, r = 46, C = 90
  let a0 = -Math.PI / 2
  const arcs = items.map((it, i) => {
    const frac = tot ? it.value / tot : 0, a1 = a0 + frac * Math.PI * 2, big = frac > 0.5 ? 1 : 0
    const p = (a, rad) => `${C + rad * Math.cos(a)} ${C + rad * Math.sin(a)}`
    const d = frac >= 0.999 ? `M ${C} ${C - R} A ${R} ${R} 0 1 1 ${C - 0.01} ${C - R} L ${C - 0.01} ${C - r} A ${r} ${r} 0 1 0 ${C} ${C - r} Z` : `M ${p(a0, R)} A ${R} ${R} 0 ${big} 1 ${p(a1, R)} L ${p(a1, r)} A ${r} ${r} 0 ${big} 0 ${p(a0, r)} Z`
    a0 = a1
    return { d, it, i, frac }
  })
  return (
    <div className="a-row a-wrap" style={{ gap: 18 }}>
      <svg viewBox="0 0 180 180" width={size} height={size} role="img" aria-label={label} className="a-chart">
        {arcs.map((a) => <path key={a.i} d={a.d} style={{ fill: COL(a.i) }}><title>{`${a.it.label}: ${fmt(a.it.value)} (${Math.round(a.frac * 100)}%)`}</title></path>)}
        {!tot && <circle cx={C} cy={C} r={(R + r) / 2} fill="none" strokeWidth={R - r} style={{ stroke: 'var(--line)' }} />}
        <text x={C} y={C - 2} textAnchor="middle" style={{ fontSize: 16, fontWeight: 800, fill: 'var(--ink)' }}>{center ?? fmt(tot)}</text>
        <text x={C} y={C + 14} textAnchor="middle">total</text>
      </svg>
      <div className="a-stack a-grow" style={{ gap: 6, minWidth: 140 }}>
        {arcs.map((a) => <div key={a.i} className="a-row sm" style={{ justifyContent: 'space-between' }}><span className="a-ellip"><i style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: COL(a.i), marginRight: 6 }} />{a.it.label}</span><b>{fmt(a.it.value)}</b></div>)}
        {!items.length && <span className="mut">No data in this period</span>}
      </div>
    </div>
  )
}
export function HBars({ items, fmt = num }) {
  const max = Math.max(1, ...items.map((i) => i.value))
  return <div className="a-stack" style={{ gap: 8 }}>{items.map((it, i) => <div key={it.label + i} className="a-hbar"><span className="a-ellip" title={it.label}>{it.label}</span><div className="tr"><i style={{ width: (it.value / max) * 100 + '%', background: COL(i) }} /></div><b>{fmt(it.value)}</b></div>)}{!items.length && <span className="mut">No data</span>}</div>
}
