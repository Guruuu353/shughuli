// "Tell me when the rider is close": this order only, or every order from now on.
import React, { useState } from 'react'
import { api } from '../api/client'
import { useAuth } from '../auth/AuthProvider'
import { useStore } from '../lib/store'

const OPTIONS = [[0, 'Off'], [500, '500 m'], [1000, '1 km'], [2000, '2 km']]

export default function AlertPick({ order }) {
  const { user, refresh } = useAuth()
  const { toast } = useStore()
  const [value, setValue] = useState(order.alertRadiusM ?? user.alertRadiusM ?? 1000)
  const [all, setAll] = useState(false)
  const save = async (radiusM, forAll) => {
    setValue(radiusM)
    try {
      await api.patch(`/orders/${order.id}/alerts`, { radiusM })
      if (forAll) { await api.patch('/me/alerts', { radiusM }); refresh().catch(() => {}) }
      if (radiusM && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {})
      toast(radiusM ? `We will alert you when the rider is ${radiusM >= 1000 ? radiusM / 1000 + ' km' : radiusM + ' m'} away${forAll ? ', for all your orders' : ''}` : 'Nearby alert is off', 'ok')
    } catch (e) { toast(e.message, 'err') }
  }
  return (
    <div className="card stack" data-testid="alert-pick">
      <b>🔔 Alert me when the rider is near</b>
      <div className="seg full">{OPTIONS.map(([m, l]) => <button type="button" key={m} className={value === m ? 'on' : ''} onClick={() => save(m, all)}>{l}</button>)}</div>
      <label className="check small"><input type="checkbox" checked={all} onChange={(e) => { setAll(e.target.checked); if (e.target.checked) save(value, true) }} /> Use this for all my orders</label>
    </div>
  )
}
