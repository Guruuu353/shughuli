import React, { useMemo } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { useApi } from '../api/hooks'

// Sticky header for help & legal pages: Back (history, else home) + Open app.
function PageBar({ title }) {
  const nav = useNavigate()
  const back = () => (window.history.state && window.history.state.idx > 0 ? nav(-1) : nav('/'))
  return (
    <div className="pagebar">
      <button type="button" className="back" onClick={back} aria-label="Go back">← Back</button>
      <b className="pagebar-t">{title}</b>
      <Link to="/" className="btn sm">Open app</Link>
    </div>
  )
}

// Renders legal/help pages (privacy, terms, how-to…) edited from the admin console.
export function PageView() {
  const { slug } = useParams()
  const { data, loading, error } = useApi(`/pages/${slug}`)
  const html = useMemo(() => (data?.bodyMd ? DOMPurify.sanitize(marked.parse(data.bodyMd)) : ''), [data])
  return (
    <>
      <PageBar title={data?.title || 'Help & legal'} />
      <div className="page prose-wrap">
        <Link to="/page" className="small green">All help & legal pages</Link>
        {loading && <p className="muted">Loading…</p>}
        {error && <p className="err-box">{error.status === 404 ? 'Page not found.' : error.message}</p>}
        {data && <><h1 className="h1">{data.title}</h1><p className="muted small">Version {data.version} · Updated {new Date(data.updatedAt).toLocaleDateString()}</p><article className="prose" dangerouslySetInnerHTML={{ __html: html }} />
          {slug === 'how-to-use' && <Link className="btn full" to="/how-it-works">▶ See the illustrated slides</Link>}</>}
      </div>
    </>
  )
}

export function PageIndex() {
  const { data } = useApi('/pages')
  const group = (k) => (data || []).filter((p) => p.kind === k)
  return (
    <>
      <PageBar title="Help & legal" />
      <div className="page prose-wrap">
        <h1 className="h1">Help & legal</h1>
        <Link className="card row between" to="/how-it-works"><b>▶ How it works (slides)</b><span>›</span></Link>
        {[['help', 'How to use Shughuli'], ['legal', 'Policies & agreements']].map(([k, label]) => (
          <section key={k}><h3>{label}</h3><div className="stack">{group(k).map((p) => <Link key={p.slug} className="card" to={`/page/${p.slug}`}>{p.title}</Link>)}</div></section>
        ))}
      </div>
    </>
  )
}
