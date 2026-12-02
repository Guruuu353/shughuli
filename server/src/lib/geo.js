const rad = (d) => (d * Math.PI) / 180
export function haversine(a, b) {
  const R = 6371
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng)
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(s))
}
export const roadKm = (a, b, factor = 1.3) => Math.max(0.3, +(haversine(a, b) * factor).toFixed(1))
// SQL fragment for distance in km from (lat,lng) params to a row's lat/lng columns (no PostGIS needed).
export const sqlDistKm = (latCol, lngCol, pLat, pLng) =>
  `(6371 * acos(least(1, cos(radians(${pLat})) * cos(radians(${latCol})) * cos(radians(${lngCol}) - radians(${pLng})) + sin(radians(${pLat})) * sin(radians(${latCol})))))`
