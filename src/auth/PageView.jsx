import React, { useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { useApi } from '../api/hooks'

// Renders legal/help pages (privacy, terms, how-to…) edited from the admin console.
export function PageView() {
  const { slug } = useParams()
  const { data, loading, error } = useApi(`/pages/${slug}`)
  const html = useMemo(() => (data?.bodyMd ? DOMPurify.sanitize(marked.parse(data.bodyMd)) : ''), [data])
  return (
    <div className="page prose-wrap">
      <Link to="/page" className="back">← All pages</Link>
      {loading && <p className="muted">Loading…</p>}
      {error && <p className="err-box">{error.status === 404 ? 'Page not found.' : error.message}</p>}
      {data && <><h1 className="h1">{data.title}</h1><p className="muted small">Version {data.version} · Updated {new Date(data.updatedAt).toLocaleDateString()}</p><article className="prose" dangerouslySetInnerHTML={{ __html: html }} /></>}
    </div>
  )
}

export function PageIndex() {
  const { data } = useApi('/pages')
  const group = (k) => (data || []).filter((p) => p.kind === k)
  return (
    <div className="page prose-wrap">
      <h1 className="h1">Help & legal</h1>
      {[['help', 'How to use Shughuli'], ['legal', 'Policies & agreements']].map(([k, label]) => (
        <section key={k}><h3>{label}</h3><div className="stack">{group(k).map((p) => <Link key={p.slug} className="card" to={`/page/${p.slug}`}>{p.title}</Link>)}</div></section>
      ))}
    </div>
  )
}
