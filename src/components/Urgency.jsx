import React from 'react'
import { URGENCY, windowLabel } from '../lib/urgency'

export default function Urgency({ order, compact }) {
  const u = URGENCY[order.urgency]
  if (!u) return null
  return <span className={'urg ' + u.cls} data-testid="urgency">⏰ {u.text}{!compact && order.urgency !== 'asap' ? ` · ${windowLabel(order.when)}` : ''}</span>
}
