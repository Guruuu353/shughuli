import React, { useRef, useState } from 'react'
import { uploadMedia } from '../marketing/media'
import { errMsg, useToast } from './lib'

// Up to 6 photos / GIFs / videos for a product or service. Value = [{type,url,poster}]. Reorder with arrows, delete with x.
export default function MediaEditor({ value = [], onChange }) {
  const toast = useToast()
  const ref = useRef(), [busy, setBusy] = useState(0)
  const move = (i, d) => { const a = [...value], j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; onChange(a) }
  const add = async (e) => {
    const files = [...(e.target.files || [])]; e.target.value = ''
    let cur = [...value]
    for (const f of files) {
      if (cur.length >= 6) { toast('At most 6 photos or videos per item', 'err'); break }
      setBusy((n) => n + 1)
      try { cur = [...cur, await uploadMedia(f)]; onChange(cur) } catch (er) { toast(errMsg(er), 'err') } finally { setBusy((n) => n - 1) }
    }
  }
  return (
    <div className="stack" style={{ gap: 6 }}>
      <label className="pt-upl-l">Photos, GIFs and videos ({value.length}/6)</label>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(96px,1fr))', gap: 8 }}>
        {value.map((m, i) => (
          <div key={m.url + i} style={{ position: 'relative', border: '1px solid #cfd8d3', borderRadius: 10, overflow: 'hidden', background: '#000' }} data-testid="media-tile">
            {m.type === 'video' ? <video src={m.url} poster={m.poster || undefined} muted playsInline style={{ width: '100%', height: 96, objectFit: 'cover' }} /> : <img src={m.url} alt="" style={{ width: '100%', height: 96, objectFit: 'cover' }} />}
            <span style={{ position: 'absolute', left: 4, top: 4, background: 'rgba(0,0,0,.6)', color: '#fff', borderRadius: 6, fontSize: 10, padding: '1px 5px' }}>{i === 0 ? 'Cover · ' : ''}{m.type}</span>
            <div style={{ display: 'flex', justifyContent: 'space-between', background: '#fff' }}>
              <button type="button" className="linkbtn" aria-label="Move earlier" disabled={i === 0} onClick={() => move(i, -1)} style={{ padding: '6px 10px' }}>←</button>
              <button type="button" className="linkbtn" aria-label="Delete" onClick={() => onChange(value.filter((_, k) => k !== i))} style={{ padding: '6px 10px', color: 'var(--red,#c00)' }}>✕</button>
              <button type="button" className="linkbtn" aria-label="Move later" disabled={i === value.length - 1} onClick={() => move(i, 1)} style={{ padding: '6px 10px' }}>→</button>
            </div>
          </div>))}
        {value.length < 6 && <button type="button" className="btn ghost" disabled={busy > 0} onClick={() => ref.current.click()} style={{ minHeight: 96 }}>{busy ? 'Uploading…' : '＋ Add'}</button>}
      </div>
      <small className="muted">Photos are shrunk automatically. GIFs are allowed. Videos up to 40 MB.</small>
      <input ref={ref} type="file" hidden multiple accept="image/*,video/mp4,video/webm,video/quicktime" onChange={add} />
    </div>
  )
}
