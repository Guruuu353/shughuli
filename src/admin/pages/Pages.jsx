import React, { useEffect, useMemo, useState } from 'react'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { api } from '../../api/client'
import { useApi } from '../../api/hooks'
import { ApiTable, Badge, Card, ErrorBox, Field, Loading, Modal, Page, Status, Switch, ago, dtl, human, useAct, useConfirm, useDrawerParam, useToast } from '../ui'

const KINDS = ['legal', 'help', 'info']
const md = (src) => DOMPurify.sanitize(marked.parse(src || '', { async: false, gfm: true }), { USE_PROFILES: { html: true } })
export const Markdown = ({ src }) => { const html = useMemo(() => md(src), [src]); return <div className="a-md" dangerouslySetInnerHTML={{ __html: html }} /> }

export default function Pages() {
  const [slug, setSlug] = useDrawerParam('slug')
  const [creating, setCreating] = useState(false), [rk, setRk] = useState(0)
  if (slug) return <Editor slug={slug} onBack={() => { setSlug(null); setRk((n) => n + 1) }} />
  const cols = [
    { key: 'title', label: 'Page', sort: true, render: (p) => <div><b>{p.title}</b><div className="xs mut mono">/{p.slug}</div></div> },
    { key: 'kind', label: 'Kind', sort: true, render: (p) => <Badge>{p.kind}</Badge> },
    { key: 'version', label: 'Version', align: 'r', sort: true, render: (p) => 'v' + p.version },
    { key: 'requiresConsent', label: 'Consent', render: (p) => (p.requiresConsent ? <Badge tone="amber">required</Badge> : <span className="mut">-</span>) },
    { key: 'published', label: 'Status', render: (p) => <Status s={p.published ? 'published' : 'draft'} /> },
    { key: 'updatedAt', label: 'Updated', sort: true, render: (p) => ago(p.updatedAt) },
  ]
  return (
    <Page title="Pages CMS" sub="Terms, privacy policy, help and info pages. Every content change is versioned." actions={<button className="a-btn" onClick={() => setCreating(true)}>+ New page</button>}>
      <ApiTable path="/admin/pages" columns={cols} rowKey="slug" refreshKey={rk} onRow={(p) => setSlug(p.slug)} noSearch emptyText="No pages yet" emptyIcon="📝" pageSize={50} />
      {creating && <NewPage onClose={() => setCreating(false)} onCreated={(s) => { setCreating(false); setSlug(s) }} />}
    </Page>
  )
}

function NewPage({ onClose, onCreated }) {
  const [f, setF] = useState({ slug: '', title: '', kind: 'info' }), [errs, setErrs] = useState({}), [busy, setBusy] = useState(false)
  const toast = useToast()
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const save = async () => {
    const er = {}
    if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(f.slug)) er.slug = 'Lowercase letters, numbers and dashes'
    if (!f.title.trim()) er.title = 'Title is required'
    setErrs(er); if (Object.keys(er).length) return
    setBusy(true)
    try { await api.post('/admin/pages', { slug: f.slug, title: f.title.trim(), kind: f.kind, bodyMd: `# ${f.title.trim()}\n\nWrite your content here.`, requiresConsent: false, published: false }); toast.ok('Page created (unpublished draft)'); onCreated(f.slug) }
    catch (e) { toast.err(e); setErrs({ slug: e.fields?.slug || (e.status === 409 ? e.message : ''), title: e.fields?.title || '' }) } finally { setBusy(false) }
  }
  return <Modal title="New page" onClose={onClose} footer={<><button className="a-btn sec" onClick={onClose}>Cancel</button><button className="a-btn" disabled={busy} onClick={save}>{busy ? 'Creating…' : 'Create page'}</button></>}>
    <div className="a-form">
      <Field label="Title" error={errs.title} className="full"><input autoFocus value={f.title} onChange={set('title')} maxLength={160} /></Field>
      <Field label="Slug" error={errs.slug} hint="URL path, e.g. refund-policy"><input value={f.slug} onChange={set('slug')} maxLength={60} className="mono" /></Field>
      <Field label="Kind"><select value={f.kind} onChange={set('kind')}>{KINDS.map((k) => <option key={k} value={k}>{human(k)}</option>)}</select></Field>
    </div>
  </Modal>
}

function Editor({ slug, onBack }) {
  const { data, error, loading, reload } = useApi('/admin/pages/' + slug)
  const [f, setF] = useState(null), [errs, setErrs] = useState({}), [busy, setBusy] = useState(false), [vv, setVv] = useState(null)
  const act = useAct(), ask = useConfirm(), toast = useToast()
  const load = (p) => setF({ title: p.title, bodyMd: p.bodyMd, kind: p.kind, requiresConsent: !!p.requiresConsent, published: !!p.published })
  useEffect(() => { if (data) load(data) }, [data?.version, data?.updatedAt]) // eslint-disable-line react-hooks/exhaustive-deps
  if (loading && !data) return <Loading />
  if (error && !data) return <Page title="Page"><ErrorBox error={error} onRetry={reload} /><button className="a-btn sec" onClick={onBack}>Back</button></Page>
  if (!data || !f) return null
  const dirty = ['title', 'bodyMd', 'kind', 'requiresConsent', 'published'].some((k) => f[k] !== (k === 'requiresConsent' || k === 'published' ? !!data[k] : data[k]))
  const contentDirty = f.title !== data.title || f.bodyMd !== data.bodyMd
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const save = async () => {
    const er = {}
    if (!f.title.trim()) er.title = 'Title is required'
    if (!f.bodyMd.trim()) er.bodyMd = 'Content cannot be empty'
    setErrs(er); if (Object.keys(er).length) return
    setBusy(true)
    try {
      const r = await api.put('/admin/pages/' + slug, { ...f, title: f.title.trim() })
      toast.ok(r.version !== data.version ? `Saved as version ${r.version}` : 'Settings saved (content unchanged, no new version)'); await reload()
    } catch (e) { toast.err(e); if (e.fields) setErrs(e.fields) } finally { setBusy(false) }
  }
  const restore = async (v) => {
    const r = await ask({ title: `Restore version ${v.version}?`, message: `The page content is replaced with “${v.title}” (v${v.version}). The current content stays in history and the restore is saved as a new version.${dirty ? ' Your unsaved edits will be lost.' : ''}`, confirmLabel: 'Restore' })
    if (r && await act(() => api.post(`/admin/pages/${slug}/restore`, { version: v.version }), `Version ${v.version} restored`)) { setVv(null); reload() }
  }
  const del = async () => {
    const r = await ask({ title: 'Delete this page?', message: `“${data.title}” and its version history will be removed. Users will no longer see it.`, confirmLabel: 'Delete page', danger: true })
    if (r && await act(() => api.del('/admin/pages/' + slug), 'Page deleted')) onBack()
  }
  const back = async () => { if (dirty) { const r = await ask({ title: 'Discard unsaved changes?', confirmLabel: 'Discard', danger: true }); if (!r) return } onBack() }
  return (
    <Page title={data.title} sub={<><span className="mono">/{slug}</span> · version {data.version} · updated {ago(data.updatedAt)}</>}
      actions={<><button className="a-btn sec" onClick={back}>← All pages</button><button className="a-btn dsec" onClick={del}>Delete</button><button className="a-btn" disabled={busy || !dirty} onClick={save}>{busy ? 'Saving…' : contentDirty ? 'Save new version' : 'Save'}</button></>}>
      <div className="a-grid a-g2">
        <Card title="Editor">
          <div className="a-stack">
            <div className="a-form">
              <Field label="Title" error={errs.title} className="full"><input value={f.title} onChange={set('title')} maxLength={160} /></Field>
              <Field label="Kind"><select value={f.kind} onChange={set('kind')}>{KINDS.map((k) => <option key={k} value={k}>{human(k)}</option>)}</select></Field>
              <Field label="Requires consent" hint="Users must accept it (e.g. Terms)"><Switch on={f.requiresConsent} onChange={(v) => setF((s) => ({ ...s, requiresConsent: v }))} label="Requires consent" /></Field>
              <Field label="Published" hint="Visible in the app"><Switch on={f.published} onChange={(v) => setF((s) => ({ ...s, published: v }))} label="Published" /></Field>
            </div>
            <Field label="Content (Markdown)" error={errs.bodyMd}><textarea className="mono" rows={22} value={f.bodyMd} onChange={set('bodyMd')} spellCheck="false" aria-label="Markdown content" style={{ minHeight: 360 }} /></Field>
            {data.requiresConsent && contentDirty && <div className="a-note">This page requires consent: saving new content creates a new version that users may need to accept again.</div>}
          </div>
        </Card>
        <div className="a-stack">
          <Card title="Live preview"><Markdown src={f.bodyMd} /></Card>
          <Card title="Version history" pad={false}>
            {!data.versions?.length ? <div className="a-state">No versions yet.</div> : data.versions.map((v) => (
              <div key={v.version} className="a-row a-between" style={{ padding: '10px 16px', borderTop: '1px solid var(--line)' }}>
                <div><b>v{v.version}</b>{v.version === data.version && <> <Badge tone="green">current</Badge></>}<div className="xs mut">{v.title} · {dtl(v.createdAt)}</div></div>
                <div className="a-row"><button className="a-btn sec sm" onClick={() => setVv(v.version)}>View</button>{v.version !== data.version && <button className="a-btn sec sm" onClick={() => restore(v)}>Restore</button>}</div>
              </div>))}
          </Card>
        </div>
      </div>
      {vv && <VersionView slug={slug} v={vv} current={data.version} onClose={() => setVv(null)} onRestore={restore} />}
    </Page>
  )
}

function VersionView({ slug, v, current, onClose, onRestore }) {
  const { data, error, loading } = useApi(`/admin/pages/${slug}/versions/${v}`)
  return <Modal wide title={`Version ${v}`} onClose={onClose} footer={data && v !== current && <button className="a-btn" onClick={() => onRestore(data)}>Restore this version</button>}>
    {loading && !data ? <Loading /> : error ? <ErrorBox error={error} /> : <><h3 style={{ marginTop: 0 }}>{data.title}</h3><div className="xs mut" style={{ marginBottom: 8 }}>{dtl(data.createdAt)}</div><Markdown src={data.bodyMd} /></>}
  </Modal>
}
