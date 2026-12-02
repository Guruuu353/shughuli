import React, { useState } from 'react'
import { api } from '../../api/client'
import { useApi } from '../../api/hooks'
import { Badge, Card, ErrorBox, Loading, Empty, Page, Switch, kes, errText, useToast } from '../ui'

// Admin decides which products are "featured": they rank first in Top products on the customer home.
export default function Featured() {
  const toast = useToast()
  const [qtext, setQtext] = useState('')
  const [only, setOnly] = useState(false)
  const r = useApi('/admin/items', { q: qtext || undefined, featured: only ? '1' : undefined, limit: 60 }, { deps: [qtext, only] })
  const flip = async (it, v) => {
    try { await api.patch('/admin/items/' + it.id, { featured: v }); r.setData((d) => d.map((x) => (x.id === it.id ? { ...x, featured: v } : x))); toast.ok(v ? 'Featured' : 'Removed from featured') }
    catch (e) { toast.err(e) }
  }
  return (
    <Page title="Featured products" sub="Featured items appear first under “Top products” on the customer home page.">
      <Card pad>
        <div className="a-row a-wrap" style={{ marginBottom: 12 }}>
          <input style={{ maxWidth: 320 }} placeholder="Search item or shop…" value={qtext} onChange={(e) => setQtext(e.target.value)} />
          <label className="a-row sm"><Switch on={only} onChange={setOnly} label="Only featured" /> Only featured</label>
        </div>
        {r.loading && !r.data ? <Loading /> : r.error ? <ErrorBox error={r.error} onRetry={r.reload} /> : !r.data?.length ? <Empty icon="🏷️" title="No items found" /> : (
          <div style={{ overflowX: "auto" }}><table className="a-table"><thead><tr><th>Item</th><th>Shop</th><th>Price</th><th>Sales</th><th>Featured</th></tr></thead>
            <tbody>{r.data.map((it) => (
              <tr key={it.id}><td>{it.name}{!it.available && <> <Badge>hidden</Badge></>}</td><td>{it.providerName}</td><td>{it.price == null ? 'Ask' : kes(it.price)}</td><td>{it.salesCount}</td>
                <td><Switch on={it.featured} onChange={(v) => flip(it, v)} label={`Feature ${it.name}`} /></td></tr>
            ))}</tbody></table></div>
        )}
      </Card>
    </Page>
  )
}
