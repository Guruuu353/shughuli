import React, { useState } from 'react'
import { ApiTable, Badge, Drawer, KV, Page, dt, dtl, human } from '../ui'
import MapPanel from '../maps'

const PREFIXES = ['auth', 'user', 'provider', 'order', 'payout', 'refund', 'banner', 'post', 'comment', 'report', 'ticket', 'settings', 'page']

export default function Audit() {
  const [sel, setSel] = useState(null)
  const [actor, setActor] = useState(null) // {id,name}
  const cols = [
    { key: 'at', label: 'When', sort: true, render: (a) => <span className="sm">{dt(a.at)}</span> },
    { key: 'actorName', label: 'Actor', render: (a) => <div>{a.actorName || <span className="mut">system</span>}<div className="xs mut">{a.actorRole}</div></div> },
    { key: 'action', label: 'Action', render: (a) => <Badge>{a.action}</Badge> },
    { key: 'entity', label: 'Target', render: (a) => (a.entity ? <span className="sm">{a.entity}{a.entityId && <span className="mono xs mut"> · {String(a.entityId).slice(0, 13)}</span>}</span> : '-') },
    { key: 'ip', label: 'IP', render: (a) => <span className="mono xs">{a.ip || '-'}</span> },
    { key: 'lat', label: 'Location', render: (a) => (a.lat != null ? <span title={`${a.lat}, ${a.lng}`}>📍</span> : <span className="mut">-</span>) },
  ]
  return (
    <Page title="Audit logs" sub="Every privileged action, with who, when and (where recorded) where from">
      {actor && <div className="a-row" style={{ marginBottom: 8 }}><Badge tone="blue">Actor: {actor.name}</Badge><button className="a-btn ghost sm" onClick={() => setActor(null)}>Clear actor filter</button></div>}
      <ApiTable path="/admin/audit" params={{ actorId: actor?.id }} columns={cols} csv="audit" onRow={setSel} pageSize={30} searchPlaceholder="Search actor name or action…" emptyText="No audit entries" emptyIcon="📜" refreshKey={actor?.id}
        filters={[{ key: 'action', label: 'Action', options: PREFIXES.map((p) => [p + '.', human(p) + ' actions']) }, { key: 'from', label: 'From', type: 'date' }, { key: 'to', label: 'To', type: 'date' }]} />
      {sel && (
        <Drawer title={sel.action} sub={dtl(sel.at)} onClose={() => setSel(null)}>
          <div className="a-stack">
            <KV items={[['Actor', sel.actorName], ['Role', sel.actorRole], ['Target', sel.entity && `${sel.entity} ${sel.entityId || ''}`], ['IP address', sel.ip], ['Device', sel.userAgent], ['Entry #', sel.id]]} />
            {sel.actorId && <div><button className="a-btn sec sm" onClick={() => { setActor({ id: sel.actorId, name: sel.actorName || sel.actorId }); setSel(null) }}>Show only this actor</button></div>}
            <div><b className="sm">Location</b>
              {sel.lat != null && sel.lng != null ? <>
                <div className="xs mut" style={{ margin: '2px 0 6px' }}>Last known position of the actor at the time: {Number(sel.lat).toFixed(5)}, {Number(sel.lng).toFixed(5)}</div>
                <MapPanel height={220} fitKey={sel.id} markers={[{ id: 'a' + sel.id, lat: sel.lat, lng: sel.lng, emoji: '📍', label: sel.actorName || 'Actor' }]} />
              </> : <div className="mut sm">No location was recorded for this action.</div>}
            </div>
            <div><b className="sm">Details</b><pre className="mono xs" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', background: 'var(--line)', borderRadius: 8, padding: 10, maxHeight: 280, overflow: 'auto' }}>{JSON.stringify(sel.meta || {}, null, 2)}</pre></div>
          </div>
        </Drawer>)}
    </Page>
  )
}
