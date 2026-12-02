import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../lib/store'
import { useMyOrders } from '../lib/useOrders'
import { STATUS, isOpen } from '../lib/copy'
import { money, fmtDate } from '../lib/geo'
import { Empty, ErrorBox, Skeleton } from '../components/ui'

export default function Orders() {
  const { t, lang } = useStore()
  const [tab, setTab] = useState('active')
  const { data, loading, error, reload } = useMyOrders('all', 50)
  const rows = data || []
  const shown = rows.filter((o) => (tab === 'active' ? isOpen(o) : !isOpen(o)))
  return (
    <div className="page">
      <h1 className="h1">{t('orders')}</h1>
      <div className="seg full" role="group"><button className={tab === 'active' ? 'on' : ''} onClick={() => setTab('active')}>{t('active')}</button><button className={tab === 'past' ? 'on' : ''} onClick={() => setTab('past')}>{t('past')}</button></div>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data && <Skeleton h={80} n={3} />}
      {data && shown.length === 0 && <><Empty emoji="🧾" text={tab === 'active' ? t('noOrders') : 'No past orders yet.'} /><Link className="btn full" to="/explore">Book an errand</Link></>}
      <div className="stack cols" style={{ marginTop: 12 }}>
        {shown.map((o) => (
          <Link key={o.id} to={`/track/${o.id}`} className="card">
            <div className="row between"><b>{o.categoryName}{o.leg === 'return' ? ' · Return trip' : ''}</b><b>{money(o.total)}</b></div>
            <div className="small muted">{o.shop?.name ? `${o.shop.name} · ` : ''}{o.pickup?.name} → {o.dropoff?.name}</div>
            <div className="row between small">
              <span className={o.status === 'delivered' && !isOpen(o) ? 'green' : o.status === 'cancelled' ? 'err' : 'pulse'}>
                {isOpen(o) && o.status === 'delivered' ? '🫧 At the laundry · tap for progress' : `${o.status === 'delivered' ? '✔' : o.status === 'cancelled' ? '✖' : '●'} ${STATUS[o.status]?.[lang === 'sw' ? 'sw' : 'label'] || o.status}`}
              </span>
              <span className="muted">#{o.id} · {fmtDate(o.createdAt)}</span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
