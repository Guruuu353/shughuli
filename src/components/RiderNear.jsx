import React from 'react'

export default function RiderNear({ riders, when }) {
  if (!riders || (when && when.day !== 'asap')) return null
  if (riders.within > 0) return <div className="pill-note">🏍️ {riders.within} rider{riders.within > 1 ? 's are' : ' is'} within {riders.radiusKm} km of the pickup right now.</div>
  return <div className="pill-note">🕒 No rider within {riders.radiusKm} km of the pickup yet{riders.nearestKm != null ? ` (nearest ${riders.nearestKm} km)` : ''}. Your order waits for the first rider who gets close, then the area widens so it is not stuck.</div>
}
